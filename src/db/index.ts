import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresAdminPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

// ---------------------------------------------------------------------------
// DDL de inicialização (CREATE/ALTER TABLE, GRANT)
// ---------------------------------------------------------------------------
//
// Em produção o usuário de runtime (SQL_USER) não tem permissão de DDL no
// schema public nem é owner das tabelas existentes, então os ensures de
// schema falham com 42501. Quando SQL_ADMIN_USER/SQL_ADMIN_PASSWORD estão
// definidos, o DDL roda por essa conexão administrativa; sem eles (ambiente
// local), cai para o pool normal. As credenciais nunca são logadas.

export function hasAdminDbCredentials(): boolean {
  return Boolean(
    process.env['SQL_ADMIN_USER']?.trim() && process.env['SQL_ADMIN_PASSWORD']?.trim()
  );
}

function createAdminPool(): Pool {
  if (!global._postgresAdminPool) {
    global._postgresAdminPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_ADMIN_USER'],
      password: process.env['SQL_ADMIN_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      // Pool mínimo e efêmero: só serve ao DDL de inicialização.
      max: 1,
      idleTimeoutMillis: 5000,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 15000,
    });

    global._postgresAdminPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL admin pool client:', err);
    });
  }
  return global._postgresAdminPool;
}

/**
 * Executa instruções DDL em sequência numa única conexão — administrativa
 * quando SQL_ADMIN_USER/SQL_ADMIN_PASSWORD existem, senão a de runtime.
 * Lança em caso de falha; quem chama decide como tratar (os ensures de
 * schema nunca derrubam o servidor).
 */
export async function executeDdl(statements: string[]): Promise<void> {
  const ddlPool = hasAdminDbCredentials() ? createAdminPool() : pool;
  const client = await ddlPool.connect();
  try {
    for (const statement of statements) {
      await client.query(statement);
    }
  } finally {
    client.release();
  }
}
