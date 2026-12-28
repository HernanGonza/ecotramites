// Tareas diarias de TODOS los módulos activos, con un solo cron:
//   npm run tareas:diarias
// Para cada módulo prendido (pagos.modulos.activo) corre lo mismo que `<modulo>:tareas`: avisos de vencimiento,
// aprobaciones sin pago vencidas y limpieza de sesiones y enlaces viejos. Un módulo apagado se saltea.
// Si un módulo falla, sigue con los demás y sale con código 1 al final (para que el cron lo deje en el log).
// Al sumar un módulo nuevo con tareas, agregarlo a TAREAS.
import { pool } from '../db.js';

const TAREAS: Record<string, () => Promise<{ procesarTareasDiarias: () => Promise<unknown> }>> = {
  fitosanitarios: () => import('../modules/fitosanitarios/avisos.js'),
  consultores: () => import('../modules/consultores/avisos.js'),
  reservas: () => import('../modules/reservas/avisos.js'),
};

const ahora = () => new Date().toISOString();
let fallas = 0;

try {
  const { rows } = await pool.query<{ slug: string }>('select slug from pagos.modulos where activo order by slug');
  if (!rows.length) console.log(`${ahora()} No hay módulos activos: nada para hacer.`);
  for (const { slug } of rows) {
    const cargar = TAREAS[slug];
    if (!cargar) {
      console.warn(`${ahora()} [${slug}] módulo activo sin tareas registradas en core/tareas-diarias.ts: se saltea.`);
      continue;
    }
    try {
      const resultado = await (await cargar()).procesarTareasDiarias();
      console.log(`${ahora()} [${slug}] ${JSON.stringify(resultado)}`);
    } catch (e) {
      fallas++;
      console.error(`${ahora()} [${slug}] ERROR: ${(e as Error).message}`);
    }
  }
} finally {
  await pool.end();
}
if (fallas) process.exitCode = 1;
