/**
 * Modificación de un certificado vigente: agregar drones o acreditar el curso de operario (prestadores).
 *
 * Es una solicitud más (`tipo_solicitud = 'modificacion'`), precargada con los datos y documentos del certificado
 * actual. Siempre la revisa un técnico; al aprobarla se emite, sin tasa, un certificado nuevo que reemplaza al
 * anterior y conserva su vencimiento (ver `emitirCertificado`).
 */
import { pool } from '../../db.js';
import type { RenovacionResponse } from '@botonera/shared';
import { ErrorSolicitud, cambiarEstado, enTransaccion } from './solicitudes.js';
import { titularesPorIds, titularesDeMail } from './titulares.js';
import { datosPrecargados } from './renovaciones.js';

export async function crearModificacion(persona: { email: string; emailCanonico: string }, certificadoId: string): Promise<RenovacionResponse> {
  if (!/^[0-9a-f-]{36}$/i.test(certificadoId)) throw new ErrorSolicitud(400, 'Elegí un certificado.');
  const { rows } = await pool.query<{ titular_id: string }>('select titular_id from public.fito_certificados where id = $1', [certificadoId]);
  if (!rows[0]) throw new ErrorSolicitud(404, 'El certificado no existe.');
  const propios = new Set(await titularesDeMail(persona.emailCanonico));
  if (!propios.has(rows[0].titular_id)) throw new ErrorSolicitud(403, 'No sos representante de ese certificado.');

  const [titular] = await titularesPorIds([rows[0].titular_id]);
  const objeto = titular?.objetos.find((o) => o.certificadoActualId === certificadoId);
  if (!objeto) throw new ErrorSolicitud(409, 'Solo se puede modificar el certificado más reciente de cada objeto.');
  if (!objeto.puedeModificar) throw new ErrorSolicitud(409, objeto.motivoNoModificar ?? 'Este certificado no se puede modificar.');

  try {
    return await enTransaccion(async (client) => {
      const f = await datosPrecargados(client, certificadoId, persona.emailCanonico);
      const { rows: nueva } = await client.query<{ id: string; numero: string }>(
        `insert into pagos.fito_solicitudes (tipo, email, email_canonico, datos, tipo_solicitud, titular_id, registro_id, modifica_certificado_id)
         values ($1, $2, $3, $4, 'modificacion', $5, $6, $7) returning id, numero`,
        [f.tipo, persona.email, persona.emailCanonico, f.datos, f.titularId, f.registroId, certificadoId],
      );
      const s = nueva[0];
      await cambiarEstado(client, { id: s.id, estado: 'borrador' }, 'borrador', { actor: 'solicitante', nota: 'Modificación iniciada.' });
      // Los documentos del certificado actual se arrastran (comparten el archivo); el poder, el que presentó esta persona.
      for (const [origen, excluirPoder] of [[f.certificadoSolicitudId, true], [f.vinculoSolicitudId, false]] as const) {
        if (!origen) continue;
        await client.query(
          `insert into pagos.fito_documentos (solicitud_id, requisito, ruta, nombre, tipo_mime, bytes, sha256, vence_en, origen_documento_id)
           select $1, d.requisito, d.ruta, d.nombre, d.tipo_mime, d.bytes, d.sha256, d.vence_en, coalesce(d.origen_documento_id, d.id)
             from pagos.fito_documentos d
            where d.solicitud_id = $2 and d.reemplazado_en is null
              and (d.requisito ${excluirPoder ? '<>' : '='} 'poder')
              and d.requisito <> 'ddjj-anual'
              and not exists (select 1 from pagos.fito_documentos x where x.solicitud_id = $1 and x.requisito = d.requisito and x.reemplazado_en is null)`,
          [s.id, origen],
        );
      }
      return { solicitudes: [{ numero: s.numero, certificadoId, estado: 'borrador', requiereRevision: true }] };
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new ErrorSolicitud(409, 'Este certificado ya tiene una modificación en curso.');
    throw e;
  }
}
