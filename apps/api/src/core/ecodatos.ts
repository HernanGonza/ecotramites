/**
 * Lo que la botonera lee de Ecodatos (usuarios, roles, áreas y formularios), siempre por la API de Supabase con la clave de
 * servicio: ya no hay conexión a su base. Los permisos se administran allá; acá solo se leen.
 *
 *   SUPABASE_URL / SUPABASE_INTERNAL_URL, SUPABASE_SERVICE_ROLE_KEY   (ver core/storage.ts)
 *   AUTH_LOCAL=true   solo desarrollo: lee las mismas tablas de la base local (db/local/ecodatos-stub.sql) en vez de Supabase.
 *
 * Auth (GoTrue):  GET /auth/v1/admin/users          → usuarios y su correo
 * PostgREST:      GET /rest/v1/<tabla>?...          → profiles, roles, areas, formularios y sus vínculos con cada usuario
 */
import { pool } from '../db.js';

/** El login de Ecodatos no se puede validar (configuración o Supabase caído): 503, no 500. */
export class ErrorAuthEcodatos extends Error {}

const env = (k: string) => (process.env[k] ?? '').trim().replace(/\/+$/, '');
const modoLocal = () => process.env.AUTH_LOCAL === 'true' && !['production', 'staging'].includes(process.env.NODE_ENV ?? '');

export interface PermisosEcodatos {
  nombre: string | null;
  esAdmin: boolean;
  formularios: { slug: string; esEditor: boolean }[];
  areas: { key: string; esEditor: boolean }[];
}

export interface AccesosEcodatos {
  administradores: { rol: string; nombre: string | null; email: string | null }[];
  areas: { area: string; area_nombre: string | null; nombre: string | null; email: string | null; es_editor: boolean }[];
  formularios: { formulario: string; nombre: string | null; email: string | null; es_editor: boolean }[];
}

// --- Cliente de Supabase ----------------------------------------------------------------------------------

function base() {
  const url = env('SUPABASE_INTERNAL_URL') || env('SUPABASE_URL');
  const clave = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !clave) throw new ErrorAuthEcodatos('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el .env de la API (reiniciala después de cargarlas).');
  return { url, clave };
}

async function pedir<T>(ruta: string): Promise<T> {
  const { url, clave } = base();
  const res = await fetch(`${url}${ruta}`, {
    headers: { Authorization: `Bearer ${clave}`, apikey: clave, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new ErrorAuthEcodatos(`Supabase respondió ${res.status} en ${ruta.split('?')[0]}.`);
  return (await res.json()) as T;
}

/** Todas las filas de una tabla de Ecodatos (PostgREST pagina de a 1000). */
async function tabla<T>(nombre: string, consulta = ''): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const parte = await pedir<T[]>(`/rest/v1/${nombre}?${consulta}${consulta ? '&' : ''}limit=1000&offset=${desde}`);
    filas.push(...parte);
    if (parte.length < 1000) return filas;
  }
}

// Los catálogos son chicos y casi no cambian: se leen una vez por minuto.
const memo = new Map<string, { vence: number; valor: Promise<unknown> }>();
function recordar<T>(clave: string, leer: () => Promise<T>): Promise<T> {
  const g = memo.get(clave);
  if (g && g.vence > Date.now()) return g.valor as Promise<T>;
  const valor = leer();
  memo.set(clave, { vence: Date.now() + 60_000, valor });
  valor.catch(() => memo.delete(clave));
  return valor;
}

interface UsuarioAuth {
  id: string;
  email?: string | null;
  banned_until?: string | null;
  deleted_at?: string | null;
}

/** Cuentas de Ecodatos (GoTrue admin). Pagina hasta agotar. */
const usuariosAuth = () =>
  recordar('usuarios', async () => {
    const todos: UsuarioAuth[] = [];
    for (let pagina = 1; pagina <= 50; pagina++) {
      const r = await pedir<{ users?: UsuarioAuth[] }>(`/auth/v1/admin/users?page=${pagina}&per_page=200`);
      const users = r.users ?? [];
      todos.push(...users);
      if (users.length < 200) break;
    }
    return todos;
  });

// --- Usuario por correo -----------------------------------------------------------------------------------

/** El usuario de Ecodatos de ese correo, sin cuentas dadas de baja ni suspendidas; ninguno o más de uno es "sin usuario". */
export async function usuarioPorEmail(email: string): Promise<{ id: string; email: string } | null> {
  const buscado = email.trim().toLowerCase();
  if (modoLocal()) {
    const { rows } = await pool.query<{ id: string; email: string }>('select id, email from auth.users where lower(email) = $1', [buscado]);
    return rows.length === 1 ? rows[0] : null;
  }
  const ahora = Date.now();
  const vigente = (u: UsuarioAuth) => !u.deleted_at && !(u.banned_until && new Date(u.banned_until).getTime() > ahora);
  // Rápido: el perfil por correo y la cuenta por id (el portal espera la respuesta solo 3 segundos).
  const perfiles = await pedir<{ id: string; email: string | null }[]>(`/rest/v1/profiles?select=id,email&email=ilike.${encodeURIComponent(buscado.replace(/[%*_]/g, ''))}&limit=3`);
  const exactos = perfiles.filter((p) => (p.email ?? '').toLowerCase() === buscado);
  if (exactos.length > 1) return null;
  if (exactos.length === 1) {
    const cuenta = await pedir<UsuarioAuth>(`/auth/v1/admin/users/${encodeURIComponent(exactos[0].id)}`).catch(() => null);
    return cuenta && vigente(cuenta) ? { id: cuenta.id, email: buscado } : null;
  }
  // Sin perfil con ese correo: se recorre la lista de cuentas (lento, pero solo en este caso).
  const coinciden = (await usuariosAuth()).filter((u) => (u.email ?? '').toLowerCase() === buscado && vigente(u));
  return coinciden.length === 1 ? { id: coinciden[0].id, email: buscado } : null;
}

// --- Permisos de una persona --------------------------------------------------------------------------------

export async function permisosEcodatos(id: string): Promise<PermisosEcodatos> {
  if (modoLocal()) return permisosLocales(id);
  const q = `user_id=eq.${encodeURIComponent(id)}`;
  const [perfil, roles, rolesDeUsuario, formularios, formDeUsuario, areas, areasDeUsuario] = await Promise.all([
    pedir<{ full_name: string | null }[]>(`/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=full_name`),
    recordar('roles', () => tabla<{ id: string; key: string; activo: boolean | null }>('roles', 'select=id,key,activo')),
    tabla<{ rol_id: string; activo: boolean | null }>('usuarios_rol', `${q}&select=rol_id,activo`),
    recordar('formularios', () => tabla<{ id: string; slug: string; activo: boolean | null }>('formularios', 'select=id,slug,activo')),
    tabla<{ formulario_id: string; es_editor: boolean | null }>('usuarios_formularios', `${q}&select=formulario_id,es_editor`),
    recordar('areas', () => tabla<{ id: string; key: string; activo: boolean | null }>('areas', 'select=id,key,activo')),
    tabla<{ area_id: string; es_editor: boolean | null; activo: boolean | null }>('usuarios_areas', `${q}&select=area_id,es_editor,activo`),
  ]);
  const rolPorId = new Map(roles.map((r) => [r.id, r]));
  const formPorId = new Map(formularios.map((f) => [f.id, f]));
  const areaPorId = new Map(areas.map((a) => [a.id, a]));
  return {
    nombre: perfil[0]?.full_name ?? null,
    esAdmin: rolesDeUsuario.some((u) => {
      const r = rolPorId.get(u.rol_id);
      return u.activo !== false && !!r && r.activo !== false && ['admin', 'superadmin'].includes(r.key);
    }),
    formularios: formDeUsuario.flatMap((u) => {
      const f = formPorId.get(u.formulario_id);
      return f && f.activo !== false ? [{ slug: f.slug, esEditor: u.es_editor ?? true }] : [];
    }),
    areas: areasDeUsuario.flatMap((u) => {
      const a = areaPorId.get(u.area_id);
      return a && a.activo !== false && u.activo !== false ? [{ key: a.key, esEditor: u.es_editor ?? true }] : [];
    }),
  };
}

async function permisosLocales(id: string): Promise<PermisosEcodatos> {
  const [perfil, admin, formularios, areas] = await Promise.all([
    pool.query<{ full_name: string | null }>('select full_name from public.profiles where id = $1', [id]),
    pool.query(
      `select 1 from public.usuarios_rol ur join public.roles r on r.id = ur.rol_id
        where ur.user_id = $1 and ur.activo and r.activo and r.key in ('admin', 'superadmin') limit 1`,
      [id],
    ),
    pool.query<{ slug: string; es_editor: boolean }>(
      `select f.slug, coalesce(uf.es_editor, true) as es_editor
         from public.usuarios_formularios uf join public.formularios f on f.id = uf.formulario_id
        where uf.user_id = $1 and f.activo`,
      [id],
    ),
    pool.query<{ key: string; es_editor: boolean }>(
      `select a.key, coalesce(ua.es_editor, true) as es_editor
         from public.usuarios_areas ua join public.areas a on a.id = ua.area_id
        where ua.user_id = $1 and ua.activo and a.activo`,
      [id],
    ),
  ]);
  return {
    nombre: perfil.rows[0]?.full_name ?? null,
    esAdmin: admin.rowCount! > 0,
    formularios: formularios.rows.map((f) => ({ slug: f.slug, esEditor: f.es_editor })),
    areas: areas.rows.map((a) => ({ key: a.key, esEditor: a.es_editor })),
  };
}

// --- Quién tiene acceso a qué (pantalla "Accesos" de administración) ----------------------------------------

export async function accesosEcodatos(): Promise<AccesosEcodatos> {
  if (modoLocal()) {
    const [admins, areas, formularios] = await Promise.all([
      pool.query(
        `select r.key as rol, p.full_name as nombre, p.email
           from public.usuarios_rol ur join public.roles r on r.id = ur.rol_id left join public.profiles p on p.id = ur.user_id
          where ur.activo and r.key in ('admin', 'superadmin') order by r.key, p.full_name nulls last`,
      ),
      pool.query(
        `select a.key as area, a.nombre as area_nombre, p.full_name as nombre, p.email, ua.es_editor
           from public.usuarios_areas ua join public.areas a on a.id = ua.area_id left join public.profiles p on p.id = ua.user_id
          where ua.activo and a.activo order by a.nombre, p.full_name nulls last`,
      ),
      pool.query(
        `select f.slug as formulario, p.full_name as nombre, p.email, uf.es_editor
           from public.usuarios_formularios uf join public.formularios f on f.id = uf.formulario_id left join public.profiles p on p.id = uf.user_id
          where f.activo order by f.slug, p.full_name nulls last`,
      ),
    ]);
    return { administradores: admins.rows, areas: areas.rows, formularios: formularios.rows };
  }
  const [perfiles, roles, rolUsuarios, formularios, formUsuarios, areas, areaUsuarios, cuentas] = await Promise.all([
    tabla<{ id: string; full_name: string | null; email: string | null }>('profiles', 'select=id,full_name,email'),
    tabla<{ id: string; key: string }>('roles', 'select=id,key'),
    tabla<{ user_id: string; rol_id: string; activo: boolean | null }>('usuarios_rol', 'select=user_id,rol_id,activo'),
    tabla<{ id: string; slug: string; activo: boolean | null }>('formularios', 'select=id,slug,activo'),
    tabla<{ user_id: string; formulario_id: string; es_editor: boolean | null }>('usuarios_formularios', 'select=user_id,formulario_id,es_editor'),
    tabla<{ id: string; key: string; nombre: string | null; activo: boolean | null }>('areas', 'select=id,key,nombre,activo'),
    tabla<{ user_id: string; area_id: string; es_editor: boolean | null; activo: boolean | null }>('usuarios_areas', 'select=user_id,area_id,es_editor,activo'),
    usuariosAuth(),
  ]);
  const perfil = new Map(perfiles.map((p) => [p.id, p]));
  const correo = new Map(cuentas.map((c) => [c.id, c.email ?? null]));
  const persona = (id: string) => ({ nombre: perfil.get(id)?.full_name ?? null, email: perfil.get(id)?.email ?? correo.get(id) ?? null });
  const orden = (a: { nombre: string | null }, b: { nombre: string | null }) => (a.nombre ?? '\uffff').localeCompare(b.nombre ?? '\uffff');
  const rolPorId = new Map(roles.map((r) => [r.id, r.key]));
  const formPorId = new Map(formularios.filter((f) => f.activo !== false).map((f) => [f.id, f.slug]));
  const areaPorId = new Map(areas.filter((a) => a.activo !== false).map((a) => [a.id, a]));
  return {
    administradores: rolUsuarios
      .filter((u) => u.activo !== false && ['admin', 'superadmin'].includes(rolPorId.get(u.rol_id) ?? ''))
      .map((u) => ({ rol: rolPorId.get(u.rol_id)!, ...persona(u.user_id) }))
      .sort((a, b) => a.rol.localeCompare(b.rol) || orden(a, b)),
    areas: areaUsuarios
      .filter((u) => u.activo !== false && areaPorId.has(u.area_id))
      .map((u) => ({ area: areaPorId.get(u.area_id)!.key, area_nombre: areaPorId.get(u.area_id)!.nombre, ...persona(u.user_id), es_editor: u.es_editor ?? true }))
      .sort((a, b) => (a.area_nombre ?? '').localeCompare(b.area_nombre ?? '') || orden(a, b)),
    formularios: formUsuarios
      .filter((u) => formPorId.has(u.formulario_id))
      .map((u) => ({ formulario: formPorId.get(u.formulario_id)!, ...persona(u.user_id), es_editor: u.es_editor ?? true }))
      .sort((a, b) => a.formulario.localeCompare(b.formulario) || orden(a, b)),
  };
}
