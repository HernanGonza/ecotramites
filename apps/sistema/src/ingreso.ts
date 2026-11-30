/** ECOtrámites tiene un solo ingreso (apps/paneles); la sesión es la misma para todos los paneles. */
export const inicioEcotramites =
  (import.meta.env.VITE_URL_PANELES as string | undefined) ||
  (import.meta.env.DEV ? 'http://localhost:5176/' : new URL('../tecnicos/', new URL(import.meta.env.BASE_URL, window.location.origin)).href);
