/**
 * Supabase Storage de Ecodatos, por su API REST con la clave de servicio (sin SDK), como
 * mapa-pronostico. Los buckets de la botonera son privados: los archivos se suben y se leen
 * solo desde la API, y a los técnicos se les dan enlaces firmados que duran minutos.
 *
 *   SUPABASE_URL               dirección pública (la de los enlaces firmados que abre el navegador)
 *   SUPABASE_INTERNAL_URL      opcional: por dónde la API le habla a Supabase dentro de la red
 *   SUPABASE_SERVICE_ROLE_KEY  clave de servicio; solo en el .env de la API, nunca en un front
 *   STORAGE_LOCAL_DIR          solo desarrollo sin red: guarda en esta carpeta en vez de Supabase
 *                              y los enlaces apuntan a /api/dev-storage (ver server.ts)
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const env = (k: string) => (process.env[k] ?? '').trim().replace(/\/+$/, '');
const base = () => env('SUPABASE_URL');
const baseInterna = () => env('SUPABASE_INTERNAL_URL') || base();
const clave = () => (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

export class ErrorStorage extends Error {}

export const storageLocalDir = () => (process.env.STORAGE_LOCAL_DIR ?? '').trim();

/** Ruta dentro de la carpeta local; rechaza cualquier intento de salirse de ella. */
export function rutaLocal(bucket: string, ruta: string): string {
  const raiz = path.resolve(storageLocalDir());
  const destino = path.resolve(raiz, bucket, ruta);
  // El bucket viene de la dirección: no puede tener barras ni puntos.
  if (!/^[a-z0-9_-]+$/i.test(bucket) || !destino.startsWith(path.join(raiz, bucket) + path.sep)) throw new ErrorStorage('Ruta de archivo inválida.');
  return destino;
}

export const storageConfigurado = () => !!storageLocalDir() || !!(base() && clave());

function encabezados(extra: Record<string, string> = {}) {
  if (!storageConfigurado()) throw new ErrorStorage('Storage no está configurado: falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.');
  return { Authorization: `Bearer ${clave()}`, apikey: clave(), ...extra };
}

/** Cada segmento de la ruta se codifica; las barras separan carpetas. */
const rutaCodificada = (ruta: string) => ruta.split('/').map(encodeURIComponent).join('/');

export async function subirArchivo(bucket: string, ruta: string, contenido: Buffer, tipoMime: string): Promise<void> {
  if (storageLocalDir()) {
    const destino = rutaLocal(bucket, ruta);
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, contenido);
    return;
  }
  const res = await fetch(`${baseInterna()}/storage/v1/object/${encodeURIComponent(bucket)}/${rutaCodificada(ruta)}`, {
    method: 'POST',
    headers: encabezados({ 'Content-Type': tipoMime }),
    body: new Uint8Array(contenido),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new ErrorStorage(`Storage respondió ${res.status} al subir: ${(await res.text().catch(() => '')).slice(0, 200)}`);
}

/** Enlace firmado para ver un archivo durante `segundos`. */
export async function enlaceFirmado(bucket: string, ruta: string, segundos = 600): Promise<string> {
  if (storageLocalDir()) return `/api/dev-storage/${encodeURIComponent(bucket)}/${rutaCodificada(ruta)}`;
  const res = await fetch(`${baseInterna()}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${rutaCodificada(ruta)}`, {
    method: 'POST',
    headers: encabezados({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn: segundos }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { signedURL?: string };
  if (!res.ok || !json.signedURL) throw new ErrorStorage(`Storage respondió ${res.status} al firmar el enlace.`);
  // signedURL viene relativo a /storage/v1 (ej. "/object/sign/bucket/ruta?token=…").
  return `${base()}/storage/v1${json.signedURL}`;
}

/** Descarga un archivo (para que la persona vea lo que subió, a través de la API). */
export async function descargarArchivo(bucket: string, ruta: string): Promise<Response> {
  if (storageLocalDir()) {
    const contenido = await readFile(rutaLocal(bucket, ruta)).catch(() => null);
    if (!contenido) throw new ErrorStorage('Storage respondió 404 al descargar.');
    return new Response(new Uint8Array(contenido), { headers: { 'Content-Type': tipoPorContenido(contenido) ?? 'application/octet-stream' } });
  }
  const res = await fetch(`${baseInterna()}/storage/v1/object/${encodeURIComponent(bucket)}/${rutaCodificada(ruta)}`, {
    headers: encabezados(),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new ErrorStorage(`Storage respondió ${res.status} al descargar.`);
  return res;
}

/** Tipo real del archivo según sus primeros bytes; no se confía en lo que declara el navegador. */
export function tipoPorContenido(contenido: Buffer): string | null {
  if (contenido.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (contenido[0] === 0xff && contenido[1] === 0xd8 && contenido[2] === 0xff) return 'image/jpeg';
  if (contenido.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/**
 * Crea en el Storage de Ecodatos los buckets privados que usan los módulos, si faltan. Antes los creaban las migraciones
 * (insert en storage.buckets), pero la base ya no es la de Ecodatos. Se llama al arrancar; si Supabase no responde solo avisa.
 */
export async function asegurarBuckets(buckets: string[]): Promise<void> {
  if (storageLocalDir() || !storageConfigurado()) return;
  for (const id of buckets) {
    try {
      const res = await fetch(`${baseInterna()}/storage/v1/bucket`, {
        method: 'POST',
        headers: encabezados({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, name: id, public: false, file_size_limit: 10485760, allowed_mime_types: ['application/pdf', 'image/jpeg', 'image/png'] }),
        signal: AbortSignal.timeout(15_000),
      });
      const texto = res.ok ? '' : await res.text().catch(() => '');
      if (res.ok) console.log(`[storage] bucket "${id}" creado`);
      else if (res.status !== 409 && !/already exists|Duplicate/i.test(texto)) console.warn(`[storage] no se pudo crear el bucket "${id}": ${res.status} ${texto.slice(0, 150)}`);
    } catch (e) {
      console.warn(`[storage] no se pudo verificar el bucket "${id}": ${(e as Error).message}`);
    }
  }
}
