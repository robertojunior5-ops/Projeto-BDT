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

let ddlDiagnosticLogged = false;

/**
 * Diagnóstico seguro do DDL (uma vez por processo): diz se as credenciais
 * administrativas chegaram ao runtime e qual usuário de conexão será usado.
 * Nome de usuário não é segredo; a senha nunca é logada. Isso distingue
 * "variáveis admin ausentes, caiu no fallback" de "admin sem permissão".
 */
function logDdlDiagnosticOnce(): void {
  if (ddlDiagnosticLogged) return;
  ddlDiagnosticLogged = true;
  const adminPresent = hasAdminDbCredentials();
  const connectionUser = adminPresent
    ? process.env['SQL_ADMIN_USER']?.trim()
    : process.env['SQL_USER']?.trim();
  console.log(
    'DDL de inicialização: ' +
      `credenciais admin presentes=${adminPresent ? 'sim' : 'não'}, ` +
      `usuário de conexão="${connectionUser || '(não definido)'}".`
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
export async function executeDdl(
  statements: string[],
  options: { connection?: 'admin' | 'runtime' } = {}
): Promise<void> {
  logDdlDiagnosticOnce();
  const useAdmin = options.connection === 'runtime' ? false : hasAdminDbCredentials();
  const ddlPool = useAdmin ? createAdminPool() : pool;
  const client = await ddlPool.connect();
  try {
    for (const statement of statements) {
      await client.query(statement);
    }
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// SQL cru parametrizado pelo pool de runtime
// ---------------------------------------------------------------------------
//
// Para objetos cujo schema só é conhecido em tempo de execução (ex.: a tabela
// de backups pode viver em public ou no schema próprio bdt_backups), o
// Drizzle com tabela fixa não serve. Os valores vão sempre como parâmetros
// ($1, $2, ...); nomes de tabela/schema interpolados vêm de listas fechadas
// validadas no chamador, nunca de entrada do usuário.

export type RuntimeQuery = <Row extends Record<string, unknown>>(
  text: string,
  params?: unknown[]
) => Promise<Row[]>;

export const queryRuntime: RuntimeQuery = async (text, params = []) => {
  const result = await pool.query(text, params as never[]);
  return result.rows;
};

/** Roda `fn` numa transação do pool de runtime (BEGIN/COMMIT/ROLLBACK). */
export async function withRuntimeTransaction<T>(
  fn: (query: RuntimeQuery) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  const query: RuntimeQuery = async (text, params = []) => {
    const result = await client.query(text, params as never[]);
    return result.rows;
  };
  try {
    await client.query('BEGIN');
    const result = await fn(query);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
