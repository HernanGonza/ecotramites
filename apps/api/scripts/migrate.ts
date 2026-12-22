// Aplica en orden los .sql de db/migrations que todavía no corrieron, cada uno en su transacción.
// Corre como `postgres` (MIGRATIONS_DATABASE_URL); la API usa el rol `botonera` (DATABASE_URL).
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const dir = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));
// Solo MIGRATIONS_DATABASE_URL: DATABASE_URL es el rol `botonera`, que no puede crear tablas ni dar permisos.
const url = process.env.MIGRATIONS_DATABASE_URL;
if (!url) throw new Error('Falta MIGRATIONS_DATABASE_URL en el .env (usuario postgres, no el rol botonera).');

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  // Un solo migrador a la vez.
  await client.query('select pg_advisory_lock(727001)');
  // Base propia en Docker (BASE_PROPIA=1): primero las tablas de plataforma que las migraciones esperan encontrar.
  if (process.env.BASE_PROPIA === '1') {
    await client.query(await readFile(fileURLToPath(new URL('../../../db/base-propia.sql', import.meta.url)), 'utf8'));
  }
  await client.query(`create schema if not exists pagos`);
  await client.query(
    `create table if not exists pagos._migraciones (
       archivo    text primary key,
       aplicada_en timestamptz not null default now()
     )`,
  );
  const hechas = new Set(
    (await client.query<{ archivo: string }>('select archivo from pagos._migraciones')).rows.map((r) => r.archivo),
  );
  const archivos = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const pendientes = archivos.filter((f) => !hechas.has(f));
  if (!pendientes.length) console.log('Nada para aplicar.');

  for (const archivo of pendientes) {
    const sql = await readFile(path.join(dir, archivo), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into pagos._migraciones (archivo) values ($1)', [archivo]);
      await client.query('commit');
      console.log(`✔ ${archivo}`);
    } catch (error) {
      await client.query('rollback');
      console.error(`✘ ${archivo}`);
      throw error;
    }
  }
  // La migración 0003 crea el rol `botonera` sin contraseña: se la ponemos acá (la sacamos del entorno, no del repo).
  const clave = process.env.BOTONERA_DB_PASSWORD;
  if (clave) {
    const { rows } = await client.query<{ sql: string }>("select format('alter role botonera password %L', $1::text) as sql", [clave]);
    await client.query(rows[0].sql);
    console.log('✔ contraseña del rol botonera');
  }
} finally {
  await client.end();
}
