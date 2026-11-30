/** Combinaciones de configuración con las que la API se niega a arrancar. */
const DOMINIO_PRODUCCION = 'ecotramites.ecologia.misiones.gob.ar';

export function problemasDeConfiguracion(env: Record<string, string | undefined>): string[] {
  const modo = env.NODE_ENV ?? '';
  const servidor = modo === 'production' || modo === 'staging';
  const problemas: string[] = [];
  if (servidor && env.AUTH_LOCAL === 'true') problemas.push('AUTH_LOCAL (paneles sin ingreso) solo se admite en desarrollo.');
  if (servidor && env.STORAGE_LOCAL_DIR?.trim()) problemas.push('STORAGE_LOCAL_DIR (archivos sin sesión) solo se admite en desarrollo.');
  if (modo !== 'production' && (env.WEB_URL ?? '').includes(DOMINIO_PRODUCCION)) {
    problemas.push(`${DOMINIO_PRODUCCION} es la dirección real: no admite modo prueba ni desarrollo (NODE_ENV debe ser production).`);
  }
  const portal = env.PORTAL_URL?.trim();
  if (modo === 'production' && portal && !portal.startsWith('https://')) problemas.push('PORTAL_URL tiene que ser https en producción.');
  if (env.LOGIN_ECODATOS?.trim() === 'false' && !portal) problemas.push('LOGIN_ECODATOS=false sin PORTAL_URL deja a todos sin ingreso.');
  return problemas;
}

export function exigirConfiguracionSegura(env: Record<string, string | undefined> = process.env) {
  const problemas = problemasDeConfiguracion(env);
  if (problemas.length) throw new Error(`Configuración no permitida:\n- ${problemas.join('\n- ')}`);
}
