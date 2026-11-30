/**
 * Ingreso a los paneles: desde ECOportal (cookie, ver portal.ts) o con el usuario de Ecodatos (Supabase Auth).
 *
 * El panel inicia sesión contra Supabase y manda el token de acceso en `Authorization: Bearer`.
 * La API lo valida preguntándole a Supabase quién es (/auth/v1/user) y después decide a qué
 * paneles entra según los permisos que esa persona ya tiene en Ecodatos (ver 0006):
 *   - admin o superadmin de Ecodatos: todos los paneles, con edición;
 *   - un formulario o un área de `modulos.config.panel`: ese panel; `es_editor` define si actúa.
 *
 *   SUPABASE_URL / SUPABASE_INTERNAL_URL  (ver core/storage.ts)
 *   SUPABASE_ANON_KEY                     clave pública de Supabase, la misma que usa el panel
 *   AUTH_LOCAL=true                       solo desarrollo sin red: no hay login, todos entran como el
 *                                         usuario de pruebas de la base local (db/local/ecodatos-stub.sql)
 */
import type { NextFunction, Request, Response } from 'express';
import { AREA_RECAUDACIONES, permisosDeUsuario, type SesionPanel } from './permisos.js';
import { loginEcodatos, origenPropio, sesionDePortal } from './portal.js';

export { AREA_RECAUDACIONES, permisosDeUsuario, type SesionPanel };

const env = (k: string) => (process.env[k] ?? '').trim().replace(/\/+$/, '');

declare module 'express-serve-static-core' {
  interface Request {
    sesionPanel?: SesionPanel;
  }
}

/** El bypass solo vale contra una base en esta misma máquina: jamás contra Ecodatos. */
const authLocal = () => process.env.AUTH_LOCAL === 'true' && !['production', 'staging'].includes(process.env.NODE_ENV ?? '') && /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? '');

const USUARIO_LOCAL = '00000000-0000-0000-0000-000000000001';

/** El login de Ecodatos no se puede validar (configuración o Supabase caído): 503, no 500. */
export class ErrorAuthEcodatos extends Error {}

// Supabase se consulta una vez por token cada minuto, no en cada pedido.
const cache = new Map<string, { sesion: SesionPanel; vence: number }>();
const CACHE_MS = 60_000;

async function usuarioDeToken(token: string): Promise<{ id: string; email: string } | null> {
  const url = env('SUPABASE_INTERNAL_URL') || env('SUPABASE_URL');
  const anon = (process.env.SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !anon) throw new ErrorAuthEcodatos('Falta SUPABASE_URL o SUPABASE_ANON_KEY en el .env de la API (reiniciala después de cargarlas).');
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anon },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new ErrorAuthEcodatos(`Supabase Auth respondió ${res.status}.`);
  const u = (await res.json()) as { id?: string; email?: string };
  return u.id ? { id: u.id, email: u.email ?? '' } : null;
}

/** Exige un usuario de Ecodatos con sesión. Deja la sesión en `req.sesionPanel`. */
export async function requiereSesionPanel(req: Request, res: Response, next: NextFunction) {
  if (authLocal()) {
    try {
      req.sesionPanel = await permisosDeUsuario(USUARIO_LOCAL, 'local@pruebas');
      return next();
    } catch (error) {
      return next(error);
    }
  }
  const token = loginEcodatos() ? /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1] : undefined;
  if (!token) {
    // Sin token: la sesión abierta desde ECOportal.
    try {
      const sesion = await sesionDePortal(req);
      if (!sesion) {
        res.status(401).json({ error: 'Su sesión venció o no ingresó todavía.' });
        return;
      }
      if (!origenPropio(req)) {
        res.status(403).json({ error: 'Pedido no permitido desde ese origen.' });
        return;
      }
      req.sesionPanel = sesion;
      return next();
    } catch (error) {
      return next(error);
    }
  }
  try {
    const guardada = cache.get(token);
    if (guardada && guardada.vence > Date.now()) {
      req.sesionPanel = guardada.sesion;
      return next();
    }
    const usuario = await usuarioDeToken(token);
    if (!usuario) {
      cache.delete(token);
      res.status(401).json({ error: 'La sesión venció. Volvé a ingresar.' });
      return;
    }
    const sesion = await permisosDeUsuario(usuario.id, usuario.email);
    cache.set(token, { sesion, vence: Date.now() + CACHE_MS });
    if (cache.size > 1000) for (const [k, v] of cache) if (v.vence <= Date.now()) cache.delete(k);
    req.sesionPanel = sesion;
    next();
  } catch (error) {
    if (error instanceof ErrorAuthEcodatos || (error as Error).name === 'TimeoutError') {
      console.error('[paneles]', (error as Error).message);
      res.status(503).json({ error: 'No se puede validar el ingreso con Ecodatos en este momento.' });
      return;
    }
    next(error);
  }
}

/** Exige acceso al panel de un módulo. Con `edicion`, además que pueda actuar. */
export function requierePanel(slug: string, { edicion = false } = {}) {
  return (req: Request, res: Response, next: NextFunction) =>
    requiereSesionPanel(req, res, (err?: unknown) => {
      if (err) return next(err);
      const modulo = req.sesionPanel!.modulos.find((m) => m.slug === slug);
      if (!modulo) {
        res.status(403).json({ error: 'Tu usuario de Ecodatos no tiene asignado este panel.' });
        return;
      }
      if (edicion && !modulo.puedeEditar) {
        res.status(403).json({ error: 'Tu usuario tiene acceso de solo lectura a este panel.' });
        return;
      }
      next();
    });
}

/** ¿Puede cambiar cosas en Recaudaciones (tarifas) y no solo mirar? Admin/superadmin, o integrante del área con es_editor. */
export const puedeEditarRecaudaciones = (s: SesionPanel) => s.usuario.esAdmin || s.areasEditor.includes(AREA_RECAUDACIONES);

/** Exige poder editar en Recaudaciones (va después de requiereRecaudaciones). */
export function requiereEdicionRecaudaciones(req: Request, res: Response, next: NextFunction) {
  if (!puedeEditarRecaudaciones(req.sesionPanel!)) {
    res.status(403).json({ error: 'Tu usuario tiene acceso de solo lectura en Recaudaciones.' });
    return;
  }
  next();
}

/** Panel financiero: admin o superadmin de Ecodatos, o integrante del área Recaudaciones. */
export function requiereRecaudaciones(req: Request, res: Response, next: NextFunction) {
  requiereSesionPanel(req, res, (err?: unknown) => {
    if (err) return next(err);
    const { usuario, areas } = req.sesionPanel!;
    if (!usuario.esAdmin && !areas.includes(AREA_RECAUDACIONES)) {
      res.status(403).json({ error: 'Tu usuario de Ecodatos no pertenece al área Recaudaciones.' });
      return;
    }
    next();
  });
}
