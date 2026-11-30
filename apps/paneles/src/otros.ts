/** Los otros paneles de ECOtrámites. Comparten la sesión: en el servidor cuelgan del mismo origen, al lado de este. */
const direccion = (variable: string | undefined, carpeta: string, puertoDev: number) =>
  variable ||
  (import.meta.env.DEV ? `http://localhost:${puertoDev}/` : new URL(`../${carpeta}/`, new URL(import.meta.env.BASE_URL, window.location.origin)).href);

export const otrosPaneles = {
  recaudaciones: direccion(import.meta.env.VITE_URL_RECAUDACIONES as string | undefined, 'recaudaciones', 5174),
  administracion: direccion(import.meta.env.VITE_URL_ADMINISTRACION as string | undefined, 'administracion', 5177),
};
