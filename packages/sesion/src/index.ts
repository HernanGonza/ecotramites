/**
 * Sesión de EMPLEADOS en los fronts (paneles, Recaudaciones, administración). Es el ÚNICO lugar que sabe con qué se
 * inicia sesión. Dos formas:
 *   - desde ECOportal: la API abre una sesión con una cookie HttpOnly (acá no se ve; los pedidos la llevan solos);
 *   - con el usuario de Ecodatos (Supabase Auth), mientras la API lo admita.
 * Los paneles solo piden el token (`token()`, null con la sesión del portal), inician (`ingresar`) y cierran (`salir`).
 * Los tres comparten el almacenamiento y la cookie: se entra una sola vez (están en el mismo origen: /tecnicos/, /recaudaciones/, /administracion/ y la pública en /).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Clave única del almacenamiento: la comparten todos los paneles del mismo origen. */
export const CLAVE_SESION_EMPLEADO = 'botonera.empleado.sesion';

export interface FormasDeIngreso {
  /** Dirección de ECOportal, o null si el ingreso por portal está apagado. */
  portalUrl: string | null;
  /** Se acepta el usuario y contraseña de Ecodatos. */
  loginEcodatos: boolean;
}

export interface SesionEmpleado {
  formasDeIngreso(): Promise<FormasDeIngreso>;
  /** Hay con qué iniciar sesión (variables de entorno cargadas). */
  configurado: boolean;
  /** Token vigente para mandar en `Authorization: Bearer`, o null si no hay sesión. Se renueva solo. */
  token(): Promise<string | null>;
  /** Inicia sesión. Lanza Error con un mensaje listo para mostrar. */
  ingresar(email: string, clave: string): Promise<void>;
  salir(): Promise<void>;
  /** Mail de la persona con sesión (para mostrarlo, p. ej. en "sin permiso"). */
  email(): Promise<string>;
  /** ¿Hay una sesión guardada? */
  haySesion(): Promise<boolean>;
  /** Avisa cuando se inicia o se cierra sesión (no cuando solo se renueva el token). Devuelve la función para dejar de escuchar. */
  alCambiar(cb: (haySesion: boolean) => void): () => void;
}

export function crearSesionEmpleado(url?: string, anon?: string, api = '/api'): SesionEmpleado {
  const supabase: SupabaseClient | null = url && anon ? createClient(url, anon, { auth: { storageKey: CLAVE_SESION_EMPLEADO } }) : null;
  const portal = async <T>(ruta: string, opciones?: RequestInit): Promise<T | null> => {
    try {
      const r = await fetch(`${api}/portal${ruta}`, opciones);
      return r.ok ? ((await r.json()) as T) : null;
    } catch {
      return null;
    }
  };
  const deEcodatos = async () => (await supabase?.auth.getSession())?.data.session ?? null;
  // Recién llegado del portal: una sesión de Ecodatos guardada (quizá de otra persona) no debe taparla.
  const limpieza = (async () => {
    if (typeof window === 'undefined') return;
    const direccion = new URL(window.location.href);
    if (direccion.searchParams.get('ingreso') !== 'portal') return;
    direccion.searchParams.delete('ingreso');
    window.history.replaceState(window.history.state, '', direccion);
    await supabase?.auth.signOut({ scope: 'local' });
  })();
  return {
    configurado: !!supabase,
    async formasDeIngreso() {
      return (await portal<FormasDeIngreso>('/config')) ?? { portalUrl: null, loginEcodatos: true };
    },
    async token() {
      await limpieza;
      return (await deEcodatos())?.access_token ?? null;
    },
    async ingresar(email, clave) {
      if (!supabase) throw new Error('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      const { error } = await supabase.auth.signInWithPassword({ email, password: clave });
      if (error) throw new Error(/invalid login credentials/i.test(error.message) ? 'El mail o la contraseña no son correctos.' : error.message);
    },
    async salir() {
      await portal('/salir', { method: 'POST' });
      // Solo esta sesión: salir de la botonera no cierra Ecodatos en otros lugares.
      await supabase?.auth.signOut({ scope: 'local' });
    },
    async email() {
      return (await deEcodatos())?.user?.email ?? (await portal<{ email: string }>('/sesion'))?.email ?? '';
    },
    async haySesion() {
      await limpieza;
      return !!(await deEcodatos()) || !!(await portal('/sesion'));
    },
    alCambiar(cb) {
      if (!supabase) return () => {};
      const { data } = supabase.auth.onAuthStateChange((evento, sesion) => {
        if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT') cb(!!sesion);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
