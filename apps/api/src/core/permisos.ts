/** Qué puede ver y hacer un empleado según sus roles, áreas y formularios de Ecodatos. */
import type { ConfigPanel, ModuloPanel, UsuarioPanel } from '@botonera/shared';
import { pool } from '../db.js';

export interface SesionPanel {
  usuario: UsuarioPanel;
  modulos: ModuloPanel[];
  /** Claves de las áreas de Ecodatos a las que pertenece (ej. 'recaudaciones'). */
  areas: string[];
  /** De esas áreas, en cuáles puede actuar (no solo mirar). */
  areasEditor: string[];
}

export async function permisosDeUsuario(id: string, email: string): Promise<SesionPanel> {
  const [perfil, admin, formularios, areas, modulos] = await Promise.all([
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
    pool.query<{ slug: string; nombre: string; panel: ConfigPanel }>(
      `select slug, nombre, config->'panel' as panel from pagos.modulos
        where activo and config ? 'panel' order by orden, nombre`,
    ),
  ]);

  const esAdmin = admin.rowCount! > 0;
  const editorFormulario = new Map(formularios.rows.map((f) => [f.slug, f.es_editor]));
  const editorArea = new Map(areas.rows.map((a) => [a.key, a.es_editor]));

  const accesibles: ModuloPanel[] = [];
  for (const m of modulos.rows) {
    if (esAdmin) {
      accesibles.push({ slug: m.slug, nombre: m.nombre, puedeEditar: true });
      continue;
    }
    const permisos = [
      ...(m.panel.formularios ?? []).filter((f) => editorFormulario.has(f)).map((f) => editorFormulario.get(f)!),
      ...(m.panel.areas ?? []).filter((a) => editorArea.has(a)).map((a) => editorArea.get(a)!),
    ];
    if (permisos.length) accesibles.push({ slug: m.slug, nombre: m.nombre, puedeEditar: permisos.some(Boolean) });
  }

  return {
    usuario: { id, email, nombre: perfil.rows[0]?.full_name ?? null, esAdmin },
    modulos: accesibles,
    areas: areas.rows.map((a) => a.key),
    areasEditor: areas.rows.filter((a) => a.es_editor).map((a) => a.key),
  };
}

/** Área de Ecodatos cuyos integrantes ven el panel financiero (el mismo criterio que la función SQL `recaudacion_puede_ver`). */
export const AREA_RECAUDACIONES = 'recaudaciones';
