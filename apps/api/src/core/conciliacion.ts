/**
 * Conciliación de pagos (tarea diaria: `npm run pagos:conciliar`).
 *
 * El aviso del banco puede perderse (el servidor estaba caído, hubo un corte, el banco no reintenta) y el contribuyente
 * puede abandonar el checkout. Esta tarea le pregunta al banco por cada orden que quedó sin resolver y:
 *   - REALIZADA con el monto exacto → la confirma (igual que un aviso: misma función, mismo enganche del módulo);
 *   - RECHAZADA / EXPIRADA / CANCELADA / VENCIDA → la deja rechazada;
 *   - todavía en curso → no toca nada;
 *   - el banco no la conoce y pasaron varios días → la deja vencida (el contribuyente nunca llegó a pagar);
 *   - el banco no responde (hoy 403) → no cambia NADA y lo informa: cerrar órdenes sin poder preguntar podría tapar un
 *     pago real. Las vencidas y rechazadas recientes también se vuelven a mirar, por si el pago llegó tarde.
 * Idempotente: se puede correr las veces que haga falta.
 */
import { pool } from '../db.js';
import { ESTADO } from './payments/macroclick.js';
import { confirmadorBanco, procesarAviso, revisarDevolucion, type Confirmador, type OrdenPago } from './pagos-online.js';

export interface ResumenConciliacion {
  omitida?: string;
  revisadas: number;
  pagadas: number;
  rechazadas: number;
  vencidas: number;
  siguenPendientes: number;
  errores: number;
  /** Pagadas que el banco ahora informa devueltas o anuladas (quedan a revisión). */
  devueltas: number;
  /** Varias consultas seguidas fallaron: el banco no responde o no habilitó la consulta. */
  bancoNoResponde: boolean;
}

const CORTE_ERRORES = 5;

export async function conciliar(opciones: { minutosMinimos?: number; diasParaVencer?: number; diasParaReverificar?: number; maximo?: number; confirmador?: Confirmador } = {}): Promise<ResumenConciliacion> {
  const minutos = opciones.minutosMinimos ?? 15;
  const diasVencer = opciones.diasParaVencer ?? 7;
  const diasReverificar = opciones.diasParaReverificar ?? 30;
  const diasDevoluciones = 60;
  const resumen: ResumenConciliacion = { revisadas: 0, pagadas: 0, rechazadas: 0, vencidas: 0, siguenPendientes: 0, errores: 0, devueltas: 0, bancoNoResponde: false };
  if (!opciones.confirmador && process.env.PAYMENT_PROVIDER !== 'macroclick') return { ...resumen, omitida: 'El proveedor de pago no es macroclick: no hay nada que conciliar.' };

  const { rows } = await pool.query<OrdenPago & { edad_min: number }>(
    // Primero las que hace más que no se miran: las abandonadas no dejan sin turno a las nuevas.
    `select id::int as id, modulo_slug, ref_id, identificador, importe_centavos::float8 as importe_centavos, estado, cuenta, referencia_externa, datos,
            (extract(epoch from now() - created_at) / 60)::float8 as edad_min
       from pagos.ordenes_pago
      where referencia_externa is not null and cuenta is not null
        and ( (estado = 'pendiente' and created_at < now() - make_interval(mins => $1))
           or (estado in ('vencida', 'rechazada') and created_at > now() - make_interval(days => $2)) )
      order by updated_at, id limit $3`,
    [minutos, diasReverificar, opciones.maximo ?? 500],
  );

  // El corte por errores es de cada cuenta: una mal configurada no frena las demás.
  const seguidos = new Map<string, number>();
  const cortadas = new Set<string>();
  const consultar = opciones.confirmador ?? confirmadorBanco;
  const preguntar = async <T>(orden: OrdenPago, fn: () => Promise<T>): Promise<T | undefined> => {
    if (cortadas.has(orden.cuenta!)) return undefined; // no se sigue golpeando a un banco que no contesta
    try {
      const r = await fn();
      seguidos.set(orden.cuenta!, 0);
      return r;
    } catch (e) {
      resumen.errores++;
      console.error(`[conciliacion] ${orden.referencia_externa}: ${(e as Error).message}`);
      const n = (seguidos.get(orden.cuenta!) ?? 0) + 1;
      seguidos.set(orden.cuenta!, n);
      if (n >= CORTE_ERRORES) {
        cortadas.add(orden.cuenta!);
        resumen.bancoNoResponde = true;
      }
      return undefined;
    }
  };

  for (const orden of rows) {
    const r = await preguntar(orden, () => consultar(orden));
    if (!cortadas.has(orden.cuenta!) || r) await pool.query('update pagos.ordenes_pago set updated_at = now() where id = $1', [orden.id]);
    if (!r) continue;
    resumen.revisadas++;
    // La respuesta ya está en mano: se reusa en vez de volver a preguntar.
    const res = await procesarAviso(orden.referencia_externa!, { cuenta: orden.cuenta!, confirmador: async () => r });
    const abandonada = r.estado === 'desconocido' || r.estadoId === ESTADO.CREADA;
    if (res === 'pagada') {
      resumen.pagadas++;
      await auditar(orden, 'conciliacion.pagada', { de: orden.estado });
    } else if (res === 'rechazada' && orden.estado === 'pendiente') {
      resumen.rechazadas++;
      await auditar(orden, 'conciliacion.rechazada', { de: orden.estado });
    } else if (abandonada && orden.estado === 'pendiente' && orden.edad_min > diasVencer * 24 * 60) {
      const u = await pool.query("update pagos.ordenes_pago set estado = 'vencida', updated_at = now() where id = $1 and estado = 'pendiente'", [orden.id]);
      if (u.rowCount) {
        resumen.vencidas++;
        await auditar(orden, 'conciliacion.vencida', { motivo: `No se completó y pasaron más de ${diasVencer} días` });
      }
    } else if (orden.estado === 'pendiente') {
      resumen.siguenPendientes++;
    }
  }

  // Devoluciones y contracargos: las pagadas recientes se vuelven a mirar una vez por día.
  const { rows: pagadas } = await pool.query<OrdenPago>(
    `select id::int as id, modulo_slug, ref_id, identificador, importe_centavos::float8 as importe_centavos, estado, cuenta, referencia_externa, datos
       from pagos.ordenes_pago
      where estado = 'pagada' and referencia_externa is not null and cuenta is not null
        and created_at > now() - make_interval(days => $1) and not (datos ? 'requiere_revision')
        and coalesce((datos->>'revisada_en')::timestamptz, 'epoch') < now() - interval '1 day'
      order by coalesce(datos->>'revisada_en', ''), id limit 200`,
    [diasDevoluciones],
  );
  for (const orden of pagadas) {
    const devuelta = await preguntar(orden, () => revisarDevolucion(orden, consultar));
    if (devuelta === undefined) continue;
    await pool.query("update pagos.ordenes_pago set datos = datos || jsonb_build_object('revisada_en', now()) where id = $1", [orden.id]);
    if (devuelta) {
      resumen.devueltas++;
      await auditar(orden, 'conciliacion.devuelta', {});
    }
  }

  await pool.query(
    "insert into pagos.auditoria (actor, accion, entidad, despues) values ('sistema', 'conciliacion', 'pagos', $1)",
    [JSON.stringify(resumen)],
  );
  return resumen;
}

const auditar = (orden: OrdenPago, accion: string, despues: Record<string, unknown>) =>
  pool.query(
    'insert into pagos.auditoria (actor, accion, entidad, entidad_id, despues) values ($1, $2, $3, $4, $5)',
    ['sistema', accion, 'orden_pago', String(orden.id), JSON.stringify({ referencia: orden.referencia_externa, ...despues })],
  );
