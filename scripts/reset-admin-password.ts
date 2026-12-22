import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { hashPassword } from '../src/lib/auth-tokens.ts';
import { createPool, db } from '../src/db/index.ts';
import { auditLogs, users } from '../src/db/schema.ts';

const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;

function getCliArg(prefix: string): string {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : '';
}

function promptHiddenPassword(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    if (!stdin.isTTY) {
      reject(
        new Error(
          'Terminal não interativo detectado. Defina a variável ADMIN_NEW_PASSWORD para executar sem prompt.'
        )
      );
      return;
    }

    let input = '';
    stdout.write(label);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          stdout.write('\n');
          reject(new Error('Operação cancelada pelo usuário.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          stdout.write('\n');
          resolve(input);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          input = input.slice(0, -1);
          continue;
        }
        if (ch >= ' ') {
          input += ch;
        }
      }
    };

    stdin.on('data', onData);
  });
}

function ensureDatabaseEnv() {
  const required = ['SQL_HOST', 'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME'] as const;
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `Variáveis de banco de dados ausentes: ${missing.join(', ')}. Configure o ambiente antes de executar.`
    );
  }
}

async function resolveAdminAccount(emailArg: string) {
  const normalizedEmail = emailArg.toLowerCase();
  if (normalizedEmail) {
    const found = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    const account = found[0];
    if (!account) {
      throw new Error(`Nenhuma conta encontrada com o e-mail/usuário "${normalizedEmail}".`);
    }
    if (account.role !== 'admin') {
      throw new Error(
        `A conta "${account.email}" não possui perfil de administrador (role atual: "${account.role}").`
      );
    }
    return account;
  }

  const admins = await db
    .select()
    .from(users)
    .where(eq(users.role, 'admin'));

  if (admins.length === 0) {
    throw new Error('Nenhuma conta de administrador encontrada no banco de dados.');
  }
  if (admins.length > 1) {
    const list = admins.map((a) => `- ${a.email}`).join('\n');
    throw new Error(
      `Mais de uma conta de administrador encontrada. Informe qual conta alterar usando --email=<email> ou ADMIN_EMAIL:\n${list}`
    );
  }
  return admins[0];
}

async function readAndValidatePassword(): Promise<string> {
  const fromEnv = process.env['ADMIN_NEW_PASSWORD'];
  let password: string;

  if (typeof fromEnv === 'string' && fromEnv.length > 0) {
    password = fromEnv;
  } else {
    password = await promptHiddenPassword('Nova senha do administrador (mín. 10 caracteres): ');
    const confirm = await promptHiddenPassword('Confirme a nova senha: ');
    if (password !== confirm) {
      throw new Error('As senhas digitadas não conferem.');
    }
  }

  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `A senha deve ter entre ${MIN_PASSWORD_LENGTH} e ${MAX_PASSWORD_LENGTH} caracteres (recebido: ${password.length}).`
    );
  }

  return password;
}

async function main() {
  ensureDatabaseEnv();

  const emailArg = getCliArg('--email=') || process.env['ADMIN_EMAIL']?.trim() || '';
  const target = await resolveAdminAccount(emailArg);
  const newPassword = await readAndValidatePassword();
  const passwordHash = await hashPassword(newPassword);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, target.id));

    await tx.insert(auditLogs).values({
      entityType: 'user',
      entityId: String(target.id),
      bulletinId: '',
      action: 'reset_admin_password_cli',
      actorUserId: target.id,
      actorName: target.name || target.email,
      actorEmail: target.email,
      actorRole: 'admin',
      details: 'Senha de administrador redefinida via script CLI.',
      createdAt: new Date().toISOString(),
    });
  });

  console.log(`Senha do administrador "${target.email}" redefinida com sucesso.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await createPool().end().catch(() => {});
  });
