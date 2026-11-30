// Tarea diaria (cron del servidor, usa este mismo .env):  npm run pagos:conciliar
// Sale con código 1 si el banco no respondió, para que el cron/monitoreo avise.
import { pool } from '../db.js';
import { conciliar } from './conciliacion.js';
// Cada módulo registra al cargarse cómo completar sus solicitudes cuando se confirma un pago (el enganche). Este script corre
// solo, fuera del servidor, así que tiene que cargarlos: si no, un pago confirmado no emitiría el certificado.
import '../modules/fitosanitarios/index.js';
import '../modules/consultores/index.js';
import '../modules/reservas/index.js';

const r = await conciliar();
if (r.omitida) {
  console.log(r.omitida);
} else {
  console.log(`Conciliación: ${r.revisadas} órdenes revisadas · ${r.pagadas} confirmadas · ${r.rechazadas} rechazadas · ${r.vencidas} vencidas · ${r.siguenPendientes} siguen pendientes · ${r.devueltas} devueltas o anuladas · ${r.errores} sin respuesta del banco.`);
  if (r.bancoNoResponde) console.error('El banco no respondió a las consultas de alguna cuenta. Revisar su configuración y la habilitación de la consulta de transacciones.');
}
await pool.end();
process.exit(r.bancoNoResponde ? 1 : 0);
