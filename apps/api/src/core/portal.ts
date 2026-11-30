/**
 * Ingreso desde ECOportal: una sola tarjeta, "ECOtrámites" (`aud` = ecotramites). El portal solo dice quién es (correo).
 * Si puede entrar, y qué ve adentro (paneles de trámites, Recaudaciones, administración), lo deciden sus áreas y
 * formularios de Ecodatos (un administrador ve todo). La misma regla responde "¿se muestra la tarjeta?" y deja entrar.
 *
 *   PORTAL_URL       dirección de ECOportal; sin ella el ingreso por portal está apagado
 *   SSO_ISSUER       emisor de los pases (por defecto PORTAL_URL)
 *   SSO_JWKS_URL     claves públicas (por defecto <SSO_ISSUER>/.well-known/jwks.json)
 *   SSO_AUDIENCE     id de este sistema en el portal (por defecto ecotramites)
 *   LOGIN_ECODATOS   `false` deja de aceptar el ingreso con usuario y contraseña de Ecodatos
 *   URL_PANELES      inicio de los paneles, solo si no es <WEB_URL sin /publico>/tecnicos
 */
import { createHash, randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { crearRutasSSO, crearVerificador } from '@ecologia/sso-kit-node';
import { pool } from '../db.js';
import { AREA_RECAUDACIONES, permisosDeUsuario, type SesionPanel } from './permisos.js';

const env = (k: string) => (process.env[k] ?? '').trim().replace(/\/+$/, '');
export const portalUrl = () => env('PORTAL_URL');
export const loginEcodatos = () => process.env.LOGIN_ECODATOS?.trim() !== 'false';

const SESION_HORAS = 8;
/** Inicio de ECOtrámites para empleados (apps/paneles). */
const inicio = () => env('URL_PANELES') || `${env('WEB_URL').replace(/\/publico$/, '')}/tecnicos`;

/** Rótulo del permiso con el que entra, o null si no tiene nada que ver acá. */
export function rolDeIngreso(s: SesionPanel): 'admin' | 'editor' | 'lector' | null {
  if (s.usuario.esAdmin) return 'admin';
  if (!s.modulos.length && !s.areas.includes(AREA_RECAUDACIONES)) return null;
  return s.modulos.some((m) => m.puedeEditar) || s.areasEditor.includes(AREA_RECAUDACIONES) ? 'editor' : 'lector';
}

/** El usuario de Ecodatos de ese correo; ninguno o más de uno es "sin usuario". */
async function usuarioDeEcodatos(email: string): Promise<{ id: string; email: string } | null> {
  const { rows } = await pool.query<{ id: string; email: string }>('select id, email from public.botonera_usuario_por_email($1)', [email]);
  return rows.length === 1 ? rows[0] : null;
}

// --- Sesión (cookie propia) --------------------------------------------------------------------------

const segura = () => env('WEB_URL').startsWith('https://');
const nombreCookie = () => (segura() ? '__Host-ecot_sesion' : 'ecot_sesion');
const hash = (v: string) => createHash('sha256').update(v).digest('hex');

export function cookieDeSesion(req: Request): string {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nombreCookie()) return /^[A-Za-z0-9_-]{43}$/.test(v.join('=')) ? v.join('=') : '';
  }
  return '';
}

function ponerCookie(res: Response, valor: string, segundos: number) {
  // Lax: se llega desde el portal con una redirección. Los cambios se protegen además controlando el origen.
  res.append('Set-Cookie', `${nombreCookie()}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${segundos}${segura() ? '; Secure' : ''}`);
}

async function abrirSesion(res: Response, usuario: { id: string; email: string }) {
  const valor = randomBytes(32).toString('base64url');
  await pool.query('delete from pagos.empleado_sesiones where created_at < now() - make_interval(hours => $1)', [SESION_HORAS]);
  await pool.query('insert into pagos.empleado_sesiones (cookie_hash, user_id, email) values ($1, $2, $3)', [hash(valor), usuario.id, usuario.email]);
  ponerCookie(res, valor, SESION_HORAS * 3600);
}

// Los permisos se releen de Ecodatos cada minuto; la sesión se mira en la base en cada pedido (salir corta al instante).
const cache = new Map<string, { sesion: SesionPanel; vence: number }>();

/** La sesión del pedido según su cookie, con los permisos actuales. Null si no hay o ya no vale. */
export async function sesionDePortal(req: Request): Promise<SesionPanel | null> {
  const cookie = cookieDeSesion(req);
  if (!cookie) return null;
  const clave = hash(cookie);
  const { rows } = await pool.query<{ user_id: string; email: string }>(
    'select user_id, email from pagos.empleado_sesiones where cookie_hash = $1 and created_at > now() - make_interval(hours => $2)',
    [clave, SESION_HORAS],
  );
  if (!rows[0]) return null;
  const guardada = cache.get(clave);
  if (guardada && guardada.vence > Date.now()) return guardada.sesion;
  // La cuenta pudo darse de baja en Ecodatos después de entrar.
  if ((await usuarioDeEcodatos(rows[0].email))?.id !== rows[0].user_id) {
    await pool.query('delete from pagos.empleado_sesiones where cookie_hash = $1', [clave]);
    return null;
  }
  const sesion = await permisosDeUsuario(rows[0].user_id, rows[0].email);
  if (cache.size > 1000) cache.clear();
  cache.set(clave, { sesion, vence: Date.now() + 60_000 });
  return sesion;
}

/** Un cambio hecho con la cookie tiene que venir de nuestras pantallas (la cookie sola no prueba la intención). */
export function origenPropio(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const sitio = req.get('sec-fetch-site');
  if (sitio) return sitio === 'same-origin';
  const origen = req.get('origin');
  const propios = [env('WEB_URL'), inicio(), ...(process.env.CORS_ORIGINS ?? '').split(',')]
    .map((u) => URL.parse(u.trim())?.origin)
    .filter(Boolean);
  return !!origen && propios.includes(origen);
}

// --- Rutas -------------------------------------------------------------------------------------------

export function crearPortalRouter(): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.get('/config', (_req, res) => void res.json({ portalUrl: portalUrl() || null, loginEcodatos: loginEcodatos() }));
  router.get('/sesion', async (req, res, next) => {
    try {
      const s = await sesionDePortal(req);
      if (!s) return void res.status(401).json({ error: 'No hay una sesión abierta.' });
      res.json({ email: s.usuario.email });
    } catch (e) {
      next(e);
    }
  });
  router.post('/salir', async (req, res, next) => {
    try {
      if (!origenPropio(req)) return void res.status(403).json({ error: 'Pedido no permitido desde ese origen.' });
      const cookie = cookieDeSesion(req);
      if (cookie) await pool.query('delete from pagos.empleado_sesiones where cookie_hash = $1', [hash(cookie)]);
      ponerCookie(res, '', 0);
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  const portal = portalUrl();
  if (!portal) return router;
  const issuer = env('SSO_ISSUER') || portal;
  const jtiStore = {
    async marcarUsado(jti: string, expira: number, ahora: number) {
      await pool.query('delete from pagos.sso_jti where expira < $1', [ahora - 120]);
      const r = await pool.query('insert into pagos.sso_jti (jti, expira) values ($1, $2) on conflict do nothing', [jti, Math.ceil(expira)]);
      return r.rowCount === 1;
    },
  };
  const audience = env('SSO_AUDIENCE') || 'ecotramites';
  const verificar = crearVerificador({
    issuer,
    audience,
    jwksUrl: env('SSO_JWKS_URL') || `${issuer}/.well-known/jwks.json`,
    permitirHttp: !['production', 'staging'].includes(process.env.NODE_ENV ?? ''),
    jtiStore,
    async buscarUsuarioPorCorreo(email) {
      const u = await usuarioDeEcodatos(email);
      const rol = u ? rolDeIngreso(await permisosDeUsuario(u.id, u.email)) : null;
      return u && rol ? { id: u.id, email: u.email, activo: true, rol } : null;
    },
  });
  // GET /api/portal/sso/acceso y POST /api/portal/sso/login
  router.use(
    crearRutasSSO({
      verificar,
      portalUrl: portal,
      inicioUrl: `${inicio()}/?ingreso=portal`,
      abrirSesion: async (_req, res, usuario) => abrirSesion(res, { id: usuario.id, email: usuario.email! }),
      alFallar: (i) => console.warn(`[portal] /sso/${i.ruta}: ${i.motivo}`),
    }),
  );
  return router;
}
