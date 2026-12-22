/**
 * Emisión de certificados, verificación pública (QR) y PDF.
 *
 * Emitir = en UNA transacción: se inserta el certificado en el historial (`public.fito_certificados`),
 * el trigger actualiza el vencimiento del registro del objeto y la solicitud pasa a `emitida`.
 * Hoy el pago no está implementado: `emitirCertificado` espera una solicitud `pagada` y la llamará el
 * flujo de pago cuando exista (o la ruta de desarrollo `EMISION_SIMULADA`, ver index.ts).
 */
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { PoolClient } from 'pg';
import { idsDeLista, itemsDeCertificado, type EstadoCertificado, type RequisitoSolicitud, type SeccionVerificacion, type VerificacionPublica } from '@botonera/shared';
import { pool } from '../../db.js';
import { ErrorSolicitud, cambiarEstado, configModulo, definicionDeTipo, requisitosDeSolicitud, type Actor, type FilaSolicitud } from './solicitudes.js';

export const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** El `tipo_id` del catálogo de Ecodatos (`tipos_fito_domi`) que corresponde al tipo del trámite. */
async function tipoDeEcodatos(client: PoolClient, slug: string): Promise<string> {
  const { rows } = await client.query<{ id: string; nombre: string }>('select id, nombre from public.tipos_fito_domi');
  const t = rows.find((r) => sinAcentos(r.nombre).startsWith(slug));
  if (!t) throw new ErrorSolicitud(409, `En Ecodatos falta el tipo "${slug}" en el catálogo de tipos de fitosanitarios.`);
  return t.id;
}

const normalizarEtiqueta = (slug: string, v: string | null) =>
  (slug === 'vehiculo' ? (v ?? '').replace(/[\s-]/g, '').toUpperCase() : (v ?? '').trim()) || null;

export interface CertificadoEmitido {
  id: string;
  numero: string;
  vigenteDesde: string;
  venceEn: string;
  registroId: string;
  codigoVerificacion: string;
}

/**
 * Emite los certificados de una solicitud pagada (uno por actividad tildada o por vehículo). Se llama dentro de una
 * transacción con la fila bloqueada: salen todos o ninguno.
 *   - Alta: crea el objeto en el registro; vale desde hoy (Argentina) por 12 meses.
 *   - Renovación anticipada: vale desde el día siguiente al vencimiento del anterior.
 *   - Renovación tardía (ya venció): vale desde hoy, sin cobertura retroactiva.
 *   - Prestador con drones sin ningún curso de operario: vence a más tardar en la fecha límite para acreditarlo.
 */
export async function emitirCertificado(client: PoolClient, s: FilaSolicitud, actor: Actor): Promise<CertificadoEmitido[]> {
  // Una modificación no paga tasa: se emite apenas la aprueba el técnico.
  const esModificacion = s.tipo_solicitud === 'modificacion';
  if (esModificacion ? s.estado !== 'aprobada' : s.estado !== 'pagada') {
    throw new ErrorSolicitud(409, esModificacion ? 'Solo se emite el certificado de una modificación aprobada.' : 'Solo se emite el certificado de una solicitud pagada.');
  }
  if (!s.titular_id) throw new ErrorSolicitud(409, 'La solicitud no tiene titular: tiene que aprobarla un técnico antes.');
  const config = await configModulo();
  const meses = (config as { renovacion?: { validezMeses?: number } }).renovacion?.validezMeses ?? 12;
  const { tipo, definicion } = definicionDeTipo(config, s.tipo);
  const items = itemsDeCertificado({ ...tipo, requisitos: definicion }, s.datos);
  if (!items.length) throw new ErrorSolicitud(409, 'La solicitud no tiene nada elegido para certificar.');
  if (s.tipo_solicitud !== 'alta' && items.length !== 1) throw new ErrorSolicitud(409, 'Una renovación o modificación es de un solo certificado.');
  const requisitos = requisitosDeSolicitud(config, s);

  const { rows: hoyRows } = await client.query<{ hoy: string }>('select public.fito_hoy()::text as hoy');
  const hoy = hoyRows[0].hoy;
  const { rows: docs } = await client.query<{ requisito: string; vence_en: string | null }>(
    'select requisito, vence_en::text from pagos.fito_documentos where solicitud_id = $1 and reemplazado_en is null',
    [s.id],
  );
  const limiteCurso = requisitos.find((r) => r.tipo === 'lista' && r.alMenosUno?.desde);
  const sinCurso =
    !!limiteCurso &&
    !idsDeLista(s.datos, limiteCurso.clave).some((id) => docs.some((d) => d.requisito === `${limiteCurso.clave}.${id}.${limiteCurso.alMenosUno!.clave}`));
  const tope = sinCurso ? limiteCurso!.alMenosUno!.desde : null;

  // Los datos generales (sin documentos ni listas) van a todos los objetos; los de un vehículo, solo al suyo.
  // La clave que reparte los certificados (actividades o vehículos) no es un dato de cada objeto.
  const reparte = tipo.certificados.por === 'solicitud' ? null : tipo.certificados.clave;
  const conValor = (r: RequisitoSolicitud) => r.tipo !== 'documento' && r.clave !== reparte && !!s.datos[r.clave];

  const emitidos: CertificadoEmitido[] = [];
  for (const item of items) {
    const propios = requisitos.filter((r) => conValor(r) && (item.item ? r.grupo?.id === item.item : true));
    const datosDelObjeto = Object.fromEntries([
      ...requisitos.filter((r) => conValor(r) && !r.grupo).map((r) => [r.clave, s.datos[r.clave]]),
      ...propios.map((r) => [item.item ? r.clave.split('.')[2] : r.clave, s.datos[r.clave]]),
      ...(item.item ? [['_item', item.item]] : []),
    ]);
    const vtvVenceEn = docs.find((d) => d.requisito === (item.item ? `${tipo.certificados.por === 'lista' ? tipo.certificados.clave : ''}.${item.item}.vtv` : 'vtv'))?.vence_en ?? null;
    const etiqueta = normalizarEtiqueta(item.slug, item.etiqueta);

    let registroId: string;
    let vigenteDesde: string;
    let renovadoDe: string | null = null;
    let venceModificacion: string | null = null;

    if (esModificacion) {
      // Reemplaza al certificado vigente y conserva su vencimiento; si ahora hay curso acreditado, ya no rige el tope del curso.
      const { rows } = await client.query<{ id: string; registro_id: string; vence_en: string; vigente: boolean; usado: boolean; base_desde: string }>(
        `select c.id, c.registro_id, c.vence_en::text,
                (c.revocado_en is null and c.vigente_desde <= $2::date and c.vence_en >= $2::date) as vigente,
                exists (select 1 from public.fito_certificados x where x.renovado_de = c.id) as usado,
                (with recursive cadena as (
                   select id, renovado_de, es_modificacion, vigente_desde from public.fito_certificados where id = c.id
                   union all
                   select p.id, p.renovado_de, p.es_modificacion, p.vigente_desde
                     from public.fito_certificados p join cadena on p.id = cadena.renovado_de where cadena.es_modificacion)
                 select vigente_desde::text from cadena where not es_modificacion limit 1) as base_desde
           from public.fito_certificados c where c.id = $1 for update`,
        [s.modifica_certificado_id, hoy],
      );
      const previo = rows[0];
      if (!previo) throw new ErrorSolicitud(409, 'El certificado que se modifica no existe.');
      if (!previo.vigente) throw new ErrorSolicitud(409, 'Solo se puede modificar un certificado vigente.');
      if (previo.usado) throw new ErrorSolicitud(409, 'Ese certificado ya fue reemplazado o renovado.');
      registroId = previo.registro_id;
      renovadoDe = previo.id;
      vigenteDesde = hoy;
      if (sinCurso) {
        venceModificacion = previo.vence_en;
      } else {
        const { rows: v } = await client.query<{ vence: string }>(
          `select greatest($1::date, (($2::date + make_interval(months => $3::int))::date - 1))::text as vence`,
          [previo.vence_en, previo.base_desde ?? hoy, meses],
        );
        venceModificacion = v[0].vence;
      }
      await client.query(
        `update public.fitosanitarios_domisanitarios
            set datos = datos || $2::jsonb, objeto_etiqueta = coalesce($3, objeto_etiqueta)
          where id = $1`,
        [registroId, JSON.stringify(datosDelObjeto), etiqueta],
      );
    } else if (s.tipo_solicitud === 'renovacion') {
      const { rows } = await client.query<{ id: string; registro_id: string; vence_en: string; revocado_en: Date | null; usado: boolean }>(
        `select c.id, c.registro_id, c.vence_en::text, c.revocado_en,
                exists (select 1 from public.fito_certificados x where x.renovado_de = c.id) as usado
           from public.fito_certificados c where c.id = $1 for update`,
        [s.renueva_certificado_id],
      );
      const previo = rows[0];
      if (!previo) throw new ErrorSolicitud(409, 'El certificado que se renueva no existe.');
      if (previo.revocado_en) throw new ErrorSolicitud(409, 'El certificado que se renueva fue revocado.');
      if (previo.usado) throw new ErrorSolicitud(409, 'Ese certificado ya fue renovado.');
      registroId = previo.registro_id;
      renovadoDe = previo.id;
      const { rows: v } = await client.query<{ desde: string }>(
        'select (case when $1::date >= $2::date then $1::date + 1 else $2::date end)::text as desde',
        [previo.vence_en, hoy],
      );
      vigenteDesde = v[0].desde;
      await client.query(
        `update public.fitosanitarios_domisanitarios
            set datos = datos || $2::jsonb, vtv_vence_en = coalesce($3::date, vtv_vence_en),
                objeto_etiqueta = coalesce($4, objeto_etiqueta)
          where id = $1`,
        [registroId, JSON.stringify(datosDelObjeto), vtvVenceEn, etiqueta],
      );
    } else {
      const tipoId = await tipoDeEcodatos(client, item.slug);
      // Si el mismo titular ya tenía este objeto registrado (ej. pasó la ventana de renovación y empezó de nuevo),
      // se reutiliza: el historial del objeto sigue siendo uno solo.
      const previo = etiqueta
        ? await client.query<{ id: string }>(
            `select id from public.fitosanitarios_domisanitarios
              where titular_id = $1 and tipo_id = $2 and lower(objeto_etiqueta) = lower($3) and revocado_en is null for update`,
            [s.titular_id, tipoId, etiqueta],
          )
        : { rows: [] as { id: string }[] };
      if (previo.rows[0]) {
        registroId = previo.rows[0].id;
        await client.query(
          'update public.fitosanitarios_domisanitarios set datos = datos || $2::jsonb, vtv_vence_en = coalesce($3::date, vtv_vence_en) where id = $1',
          [registroId, JSON.stringify(datosDelObjeto), vtvVenceEn],
        );
      } else {
        const { rows } = await client.query<{ id: string }>(
          `insert into public.fitosanitarios_domisanitarios (titular_id, tipo_id, objeto_etiqueta, datos, vtv_vence_en)
           values ($1, $2, $3, $4, $5) returning id`,
          [s.titular_id, tipoId, etiqueta, JSON.stringify(datosDelObjeto), vtvVenceEn],
        );
        registroId = rows[0].id;
      }
      vigenteDesde = hoy;
    }

    const { rows: reg } = await client.query<{ tipo_id: string | null }>('select tipo_id from public.fitosanitarios_domisanitarios where id = $1', [registroId]);
    const { rows } = await client.query<{ id: string; numero: string; vigente_desde: string; vence_en: string; codigo_verificacion: string }>(
      `insert into public.fito_certificados (registro_id, titular_id, tipo_id, solicitud_id, orden_id, vigente_desde, vence_en, renovado_de, es_modificacion)
       values ($1, $2, $3, $4, null, $5::date,
               coalesce($9::date, (select case when $8::date > $5::date then least(normal, $8::date) else normal end
                  from (select (($5::date + make_interval(months => $6::int))::date - 1) as normal) x)), $7, $10)
       returning id, numero, vigente_desde::text, vence_en::text, codigo_verificacion`,
      [registroId, s.titular_id, reg[0]?.tipo_id ?? null, s.id, vigenteDesde, meses, renovadoDe, tope, venceModificacion, esModificacion],
    );
    const c = rows[0];
    emitidos.push({ id: c.id, numero: c.numero, vigenteDesde: c.vigente_desde, venceEn: c.vence_en, registroId, codigoVerificacion: c.codigo_verificacion });
  }

  await cambiarEstado(
    client, s, 'emitida',
    { ...actor, nota: `${emitidos.length === 1 ? 'Certificado' : 'Certificados'} ${emitidos.map((c) => c.numero).join(', ')} ${emitidos.length === 1 ? 'emitido' : 'emitidos'}.` },
    { registro_id: emitidos[0].registroId, certificado_id: emitidos[0].id },
  );
  return emitidos;
}

// --- Verificación pública (QR) ---------------------------------------------------------------------

const CLAVES_DEL_TITULAR = new Set(['identificador', 'titular', 'telefono', 'domicilio', 'representa', 'declaracion', 'poder']);
const fechaCorta = (iso: string) => iso.split('-').reverse().join('/');

/** Los datos del trámite tal como los cargó la persona, con las etiquetas del formulario: generales primero, después un bloque por ítem. */
async function seccionesDe(
  tipoNombre: string | null, datos: Record<string, string>, solicitudId: string | null,
): Promise<SeccionVerificacion[]> {
  const config = await configModulo();
  const nombre = sinAcentos(tipoNombre ?? '');
  const tipo = config.solicitud.tipos.find((t) => {
    const regla = t.certificados;
    const posibles = regla.por === 'opcion' ? (t.requisitos.find((r) => r.clave === regla.clave)?.elecciones ?? []).map((e) => e.valor) : [regla.slug];
    return posibles.some((p) => nombre.startsWith(p));
  });
  if (!tipo) return [];
  const definicion = definicionDeTipo(config, tipo.slug).definicion;
  const docs = new Map<string, string | null>();
  if (solicitudId) {
    const { rows } = await pool.query<{ requisito: string; vence_en: string | null }>(
      'select requisito, vence_en::text from pagos.fito_documentos where solicitud_id = $1 and reemplazado_en is null', [solicitudId],
    );
    for (const d of rows) docs.set(d.requisito, d.vence_en);
  }
  const valorDe = (r: RequisitoSolicitud, v: string) =>
    r.tipo === 'multiple' ? v.split(',').filter(Boolean).map((x) => r.elecciones?.find((e) => e.valor === x)?.etiqueta ?? x).join(', ')
    : r.tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fechaCorta(v) : v;
  const estadoDoc = (clave: string) => (docs.has(clave) ? (docs.get(clave) ? `Presentado (vence ${fechaCorta(docs.get(clave)!)})` : 'Presentado') : 'Sin presentar');

  const generales: SeccionVerificacion['filas'] = [];
  const porItem: SeccionVerificacion[] = [];
  for (const r of definicion) {
    if (CLAVES_DEL_TITULAR.has(r.clave) || (tipo.certificados.por !== 'solicitud' && r.clave === tipo.certificados.clave && r.tipo !== 'lista')) continue;
    if (r.tipo === 'lista') {
      idsDeLista(datos, r.clave).forEach((id, i) => {
        const filas: SeccionVerificacion['filas'] = [];
        for (const c of r.campos ?? []) {
          const clave = `${r.clave}.${id}.${c.clave}`;
          if (c.tipo === 'documento') {
            if (docs.has(clave) || c.obligatorio) filas.push({ etiqueta: c.etiqueta, valor: estadoDoc(clave) });
          } else if (datos[clave] || (tipo.certificados.por === 'lista' && datos[c.clave])) {
            filas.push({ etiqueta: c.etiqueta, valor: valorDe(c, datos[clave] ?? datos[c.clave]) });
          }
        }
        if (filas.length) porItem.push({ titulo: `${r.item ?? r.etiqueta} ${i + 1}`, filas });
      });
      // Si es un certificado por ítem (vehículo), sus campos están sin prefijo: se muestran como datos generales.
      if (tipo.certificados.por === 'lista' && tipo.certificados.clave === r.clave) {
        for (const c of r.campos ?? []) {
          if (c.tipo !== 'documento' && datos[c.clave]) generales.push({ etiqueta: c.etiqueta, valor: valorDe(c, datos[c.clave]) });
          else if (c.tipo === 'documento' && docs.has(`${r.clave}.${datos._item}.${c.clave}`)) generales.push({ etiqueta: c.etiqueta, valor: estadoDoc(`${r.clave}.${datos._item}.${c.clave}`) });
        }
        porItem.length = 0;
      }
      continue;
    }
    if (r.tipo === 'documento') {
      if (docs.has(r.clave) && docs.get(r.clave)) generales.push({ etiqueta: r.etiqueta, valor: `Vence ${fechaCorta(docs.get(r.clave)!)}` });
      continue;
    }
    if (datos[r.clave]) generales.push({ etiqueta: r.etiqueta, valor: valorDe(r, datos[r.clave]) });
  }
  return [...(generales.length ? [{ titulo: null, filas: generales }] : []), ...porItem];
}

/** Información completa de un certificado por su código del QR. Null si no existe (la respuesta es siempre la misma). */
export async function verificarPorCodigo(codigo: string): Promise<VerificacionPublica | null> {
  if (!/^[0-9a-f]{64}$/.test(codigo)) return null;
  const { rows } = await pool.query<{
    id: string; numero: string; estado: EstadoCertificado; tipo_nombre: string | null; objeto_etiqueta: string | null; vigente_desde: string;
    vence_en: string; titular: string; vtv_vence_en: string | null; emitido_en: Date; dni: string | null; cuit: string | null; domicilio: string | null;
    datos: Record<string, string>; solicitud_id: string | null; revocado_motivo: string | null;
    reemplazo_numero: string | null; reemplazo_codigo: string | null; reemplaza: string | null;
  }>(
    `select c.id, c.numero, c.estado, t.nombre as tipo_nombre, r.objeto_etiqueta, c.vigente_desde::text, c.vence_en::text, ti.nombre as titular,
            r.vtv_vence_en::text, c.emitido_en, ti.dni, ti.cuit, ti.domicilio, r.datos, c.solicitud_id, c.revocado_motivo,
            (select x.numero from public.fito_certificados x where x.renovado_de = c.id and x.es_modificacion) as reemplazo_numero,
            (select x.codigo_verificacion from public.fito_certificados x where x.renovado_de = c.id and x.es_modificacion) as reemplazo_codigo,
            (select p.numero from public.fito_certificados m join public.fito_certificados p on p.id = m.renovado_de where m.id = c.id and m.es_modificacion) as reemplaza
       from public.fito_certificados_estado c
       join public.fitosanitarios_domisanitarios r on r.id = c.registro_id
       join public.fito_titulares ti on ti.id = c.titular_id
       left join public.tipos_fito_domi t on t.id = c.tipo_id
      where c.codigo_verificacion = $1`,
    [codigo],
  );
  const f = rows[0];
  if (!f) return null;
  const estado: EstadoCertificado = f.reemplazo_numero && f.estado !== 'revocado' ? 'reemplazado' : f.estado;
  return {
    numero: f.numero,
    estado,
    tipoNombre: f.tipo_nombre,
    etiqueta: f.objeto_etiqueta,
    vigenteDesde: f.vigente_desde,
    venceEn: f.vence_en,
    emitidoEn: f.emitido_en.toISOString(),
    titular: f.titular,
    titularIdentificador: f.cuit ?? f.dni,
    titularDomicilio: f.domicilio,
    vtvVenceEn: f.vtv_vence_en,
    secciones: await seccionesDe(f.tipo_nombre, f.datos ?? {}, f.solicitud_id),
    revocadoMotivo: f.estado === 'revocado' ? f.revocado_motivo : null,
    reemplazadoPor: f.reemplazo_numero && f.reemplazo_codigo ? { numero: f.reemplazo_numero, codigo: f.reemplazo_codigo } : null,
    reemplaza: f.reemplaza,
  };
}

export const urlVerificacion = (codigo: string) => `${(process.env.WEB_URL ?? 'http://localhost:5173').replace(/\/+$/, '')}/pagar/fitosanitarios/verificar/${codigo}`;

// --- PDF con QR --------------------------------------------------------------------------------------

const fechaLarga = (iso: string) => {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
};

/** El PDF se arma al pedirlo, a partir de los datos del historial: no se guarda ni se puede desactualizar. */
export async function pdfDeCertificado(certificadoId: string): Promise<{ numero: string; pdf: Buffer } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(certificadoId)) return null;
  const { rows } = await pool.query<{ codigo_verificacion: string }>('select codigo_verificacion from public.fito_certificados where id = $1', [certificadoId]);
  if (!rows[0]) return null;
  const v = await verificarPorCodigo(rows[0].codigo_verificacion);
  if (!v) return null;
  const qr = await QRCode.toBuffer(urlVerificacion(rows[0].codigo_verificacion), { margin: 1, width: 220, errorCorrectionLevel: 'M' });

  const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: `Certificado ${v.numero}`, Author: 'Ministerio de Ecología de Misiones' } });
  const partes: Buffer[] = [];
  doc.on('data', (b: Buffer) => partes.push(b));
  const fin = new Promise<void>((ok) => doc.on('end', () => ok()));

  doc.fillColor('#2f5540').fontSize(11).text('MINISTERIO DE ECOLOGÍA Y RECURSOS NATURALES RENOVABLES · MISIONES', { align: 'center' });
  doc.moveDown(1.5).fontSize(22).text('Certificado de fitosanitarios y domisanitarios', { align: 'center' });
  doc.moveDown(0.5).fontSize(13).fillColor('#21130d').text(`N.º ${v.numero}`, { align: 'center' });
  doc.moveDown(2);
  // El PDF lleva lo esencial; el detalle completo está en la página que abre el QR (ver `verificarPorCodigo`).
  const fila = (k: string, val: string | null) => {
    if (!val) return;
    doc.fontSize(10).fillColor('#6b6152').text(k.toUpperCase(), { align: 'center' });
    doc.fontSize(15).fillColor('#21130d').text(val, { align: 'center' }).moveDown(0.8);
  };
  fila('Titular', v.titular);
  fila('Tipo', [v.tipoNombre, v.etiqueta].filter(Boolean).join(' · ') || null);
  fila('Vence el', fechaLarga(v.venceEn));
  if (v.estado === 'revocado') doc.fontSize(14).fillColor('#a23b3b').text('CERTIFICADO REVOCADO', { align: 'center' });

  doc.image(qr, doc.page.width / 2 - 90, doc.y + 20, { width: 180 });
  doc.y += 220;
  doc.fontSize(10).fillColor('#6b6152').text('Escaneá el código para ver todos los datos del certificado y comprobar que está vigente.', { align: 'center' });
  doc.end();
  await fin;
  return { numero: v.numero, pdf: Buffer.concat(partes) };
}
