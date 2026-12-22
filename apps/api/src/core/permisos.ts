/** Qué puede ver y hacer un empleado según sus roles, áreas y formularios de Ecodatos. */
import type { ConfigPanel, ModuloPanel, UsuarioPanel } from '@botonera/shared';
import { pool } from '../db.js';
import { permisosEcodatos } from './ecodatos.js';

export interface SesionPanel {
  usuario: UsuarioPanel;
  modulos: ModuloPanel[];
  /** Claves de las áreas de Ecodatos a las que pertenece (ej. 'recaudaciones'). */
  areas: string[];
  /** De esas áreas, en cuáles puede actuar (no solo mirar). */
  areasEditor: string[];
}

export async function permisosDeUsuario(id: string, email: string): Promise<SesionPanel> {
  const [eco, modulos] = await Promise.all([
    permisosEcodatos(id),
    pool.query<{ slug: string; nombre: string; panel: ConfigPanel }>(
      `select slug, nombre, config->'panel' as panel from pagos.modulos
        where activo and config ? 'panel' order by orden, nombre`,
    ),
  ]);

  const esAdmin = eco.esAdmin;
  const editorFormulario = new Map(eco.formularios.map((f) => [f.slug, f.esEditor]));
  const editorArea = new Map(eco.areas.map((a) => [a.key, a.esEditor]));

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
    usuario: { id, email, nombre: eco.nombre, esAdmin },
    modulos: accesibles,
    areas: eco.areas.map((a) => a.key),
    areasEditor: eco.areas.filter((a) => a.esEditor).map((a) => a.key),
  };
}

/** Área de Ecodatos cuyos integrantes ven el panel financiero (el mismo criterio que la función SQL `recaudacion_puede_ver`). */
export const AREA_RECAUDACIONES = 'recaudaciones';
