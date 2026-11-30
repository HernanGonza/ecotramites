import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Sin esto, que la base corte una conexión inactiva termina el proceso entero. El pool abre otra sola.
pool.on('error', (e) => console.error(`Se perdió una conexión con la base: ${e.message}`));
