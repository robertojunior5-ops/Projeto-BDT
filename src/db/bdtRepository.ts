import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import type {
  AccountUser,
  AdminReportBulletinItem,
  AdminReportFilters,
  AdminReportResponse,
  AuditLogEntry,
  BackupAuditAction,
  BackupBulletinRecord,
  BackupImportMode,
  BackupImportResult,
  BackupUserRecord,
  BackupVehicleRecord,
  BulletinTrip,
  DailyVehicleBulletinSummary,
  DailyVehicleDashboardResponse,
  DailyVehicleGroup,
  DailyVehicleTripEntry,
  PasswordResetRequestItem,
  ServerBackupRecord,
  UserRole,
  VehiclePerimeterPhotos,
} from '../types.ts';
import {
  db,
  executeDdl,
  hasAdminDbCredentials,
  queryRuntime,
  withRuntimeTransaction,
} from './index.ts';
import {
  auditLogs,
  bulletins,
  passwordResetRequests,
  passwordResetTokens,
  trips,
  users,
  type AuditLogRow,
  type BulletinRow,
  type TripRow,
  type UserRow,
} from './schema.ts';

export class DomainError extends Error {
  status: number;
  details?: Record<string, unknown>;
  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function normalizeUserRole(raw: unknown): UserRole {
  if (raw === 'admin' || raw === 'gestor') return raw;
  return 'motorista';
}

export function isFleetSupervisor(user: UserRow): boolean {
  const role = normalizeUserRole(user.role);
  return role === 'admin' || role === 'gestor';
}

export function toAccountUser(row: UserRow): AccountUser {
  return {
    id: row.id,
    uid: row.uid,
    name: row.name,
    email: row.email,
    role: normalizeUserRole(row.role),
    active: Boolean(row.active),
    recoveryEmail: row.recoveryEmail || '',
    mustChangePassword: Boolean(row.mustChangePassword),
    createdAt: row.createdAt ? row.createdAt.toISOString() : undefined,
  };
}

function safeParseCheckMap(raw: string): Record<string, 'S' | 'N' | 'A' | ''> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function safeParseVehiclePhotos(raw: string): VehiclePerimeterPhotos {
  const empty: VehiclePerimeterPhotos = {
    frente: '',
    lateralEsquerda: '',
    lateralDireita: '',
    traseira: '',
  };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
    return {
      frente: typeof parsed.frente === 'string' ? parsed.frente : '',
      lateralEsquerda: typeof parsed.lateralEsquerda === 'string' ? parsed.lateralEsquerda : '',
      lateralDireita: typeof parsed.lateralDireita === 'string' ? parsed.lateralDireita : '',
      traseira: typeof parsed.traseira === 'string' ? parsed.traseira : '',
    };
  } catch {
    return empty;
  }
}

export function rowToBulletin(row: BulletinRow, ownerUid = '') {
  return {
    id: row.id,
    ownerId: ownerUid || String(row.userId),
    bulletinNumber: row.bulletinNumber,
    date: row.date,
    status: row.status === 'finalizado' ? ('finalizado' as const) : ('rascunho' as const),
    plate: row.plate,
    model: row.model,
    color: row.color,
    year: row.year,
    currentKm: Number(row.currentKm) || 0,
    driverName: row.driverName,
    sector: row.sector,
    fuelInitial: Number(row.fuelInitial) || 0,
    fuelFinal: Number(row.fuelFinal) || 0,
    refueled: Boolean(row.refueled),
    refueledLiters: Number(row.refueledLiters) || 0,
    tires: safeParseCheckMap(row.tiresJson),
    checklist: safeParseCheckMap(row.checklistJson),
    vehiclePhotos: safeParseVehiclePhotos(row.vehiclePhotosJson),
    observations: row.observations,
    fleetManagerSignature: row.fleetManagerSignature,
    fleetReleased:
      row.fleetReleased === 'liberado' || row.fleetReleased === 'nao_liberado'
        ? (row.fleetReleased as 'liberado' | 'nao_liberado')
        : ('pendente' as const),
    notReleasedReason: row.notReleasedReason,
    residenceAddress: row.residenceAddress,
    residenceDepartureTime: row.residenceDepartureTime,
    residenceDepartureKm: Number(row.residenceDepartureKm) || 0,
    companyArrivalTime: row.companyArrivalTime,
    companyArrivalKm: Number(row.companyArrivalKm) || 0,
    team: row.team,
    driverSignature: row.driverSignature,
    additionalObservations: row.additionalObservations,
    createdByName: row.createdByName || row.driverName,
    createdByEmail: row.createdByEmail || '',
    updatedByName: row.updatedByName || row.createdByName || row.driverName,
    updatedByEmail: row.updatedByEmail || row.createdByEmail || '',
    updatedByRole: row.updatedByRole || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function rowToAuditLog(row: AuditLogRow): AuditLogEntry {
  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    bulletinId: row.bulletinId,
    action: row.action,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    details: row.details,
    createdAt: row.createdAt,
  };
}

export function rowToTrip(row: TripRow, ownerUid = '') {
  const sev = row.roadConditionSeverity;
  return {
    id: row.id,
    ownerId: ownerUid || 'postgres',
    bulletinId: row.bulletinId,
    orderIndex: Number(row.orderIndex) || 1,
    destination: row.destination,
    serviceOrderNumber: row.serviceOrderNumber,
    mechanic: row.mechanic || '',
    departureTime: row.departureTime,
    departureKm: Number(row.departureKm) || 0,
    arrivalTime: row.arrivalTime,
    arrivalKm: Number(row.arrivalKm) || 0,
    serviceExecuted: row.serviceExecuted,
    nextDepartureTime: row.nextDepartureTime,
    roadConditionSummary: row.roadConditionSummary,
    roadConditionSeverity:
      sev === 'livre' || sev === 'moderado' || sev === 'critico'
        ? (sev as 'livre' | 'moderado' | 'critico')
        : ('desconhecido' as const),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface SanitizedBulletinPayload {
  bulletinNumber: string;
  date: string;
  plate: string;
  model: string;
  color: string;
  year: string;
  currentKm: number;
  driverName: string;
  sector: string;
  fuelInitial: number;
  fuelFinal: number;
  refueled: boolean;
  refueledLiters: number;
  tiresJson: string;
  checklistJson: string;
  vehiclePhotosJson: string;
  observations: string;
  fleetManagerSignature: string;
  fleetReleased: 'pendente' | 'liberado' | 'nao_liberado';
  notReleasedReason: string;
  residenceAddress: string;
  residenceDepartureTime: string;
  residenceDepartureKm: number;
  companyArrivalTime: string;
  companyArrivalKm: number;
  team: string;
  driverSignature: string;
  additionalObservations: string;
}

export interface SanitizedTripPayload {
  orderIndex: number;
  destination: string;
  serviceOrderNumber: string;
  mechanic: string;
  departureTime: string;
  departureKm: number;
  arrivalTime: string;
  arrivalKm: number;
  serviceExecuted: string;
  nextDepartureTime: string;
  roadConditionSummary: string;
  roadConditionSeverity: 'livre' | 'moderado' | 'critico' | 'desconhecido';
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function writeAuditLog(
  tx: Pick<typeof db, 'insert'>,
  input: {
    entityType: 'bulletin' | 'trip' | 'user' | 'backup';
    entityId: string;
    bulletinId?: string;
    action: string;
    actor: UserRow;
    details: string;
    createdAt?: string;
  }
) {
  await tx.insert(auditLogs).values({
    entityType: input.entityType,
    entityId: input.entityId,
    bulletinId: input.bulletinId ?? '',
    action: input.action,
    actorUserId: input.actor.id,
    actorName: input.actor.name || input.actor.email,
    actorEmail: input.actor.email,
    actorRole: normalizeUserRole(input.actor.role),
    details: input.details,
    createdAt: input.createdAt || new Date().toISOString(),
  });
}

export async function registerUserAccount(input: {
  name: string;
  email: string;
  passwordHash: string;
  explicitRole?: UserRole;
}): Promise<UserRow> {
  try {
    const uid = generateId('usr');
    return await db.transaction(async (tx) => {
      let assignedRole: UserRole;
      if (input.explicitRole) {
        assignedRole = input.explicitRole;
      } else {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(928173)`);
        const countRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users);
        if ((countRows[0]?.count ?? 0) > 0) {
          throw new DomainError(
            403,
            'Cadastro público fechado. Peça a um administrador para criar sua conta.'
          );
        }
        assignedRole = 'admin';
      }

      const result = await tx
        .insert(users)
        .values({
          uid,
          name: input.name,
          email: input.email.toLowerCase(),
          passwordHash: input.passwordHash,
          role: assignedRole,
          active: true,
        })
        .returning();
      return result[0];
    });
  } catch (error: any) {
    if (error instanceof DomainError) throw error;
    const code = error?.code ?? error?.cause?.code;
    if (code === '23505') {
      throw new DomainError(409, 'Já existe uma conta cadastrada com este e-mail ou usuário.');
    }
    console.error('Database user registration failed:', error);
    throw new Error('Falha ao criar conta no banco de dados.', { cause: error });
  }
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database find user failed:', error);
    throw new Error('Erro ao consultar conta no banco de dados.', { cause: error });
  }
}

export async function countUserAccounts(): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users);
  return rows[0]?.count ?? 0;
}

export async function resetUserPasswordByAdmin(
  targetUserId: number,
  passwordHash: string
): Promise<AccountUser> {
  const updated = await db
    .update(users)
    .set({ passwordHash, mustChangePassword: false })
    .where(eq(users.id, targetUserId))
    .returning();
  if (!updated[0]) {
    throw new DomainError(404, 'Conta de usuário não encontrada.');
  }
  return toAccountUser(updated[0]);
}

export async function getUserByIdAndUid(userId: number, uid: string): Promise<UserRow> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.uid, uid)))
      .limit(1);
    if (!rows[0]) {
      throw new DomainError(401, 'Sessão inválida. Faça login novamente.');
    }
    if (!rows[0].active) {
      throw new DomainError(403, 'Esta conta foi desativada pelo administrador.');
    }
    return rows[0];
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database verify user failed:', error);
    throw new Error('Erro ao validar usuário no banco de dados.', { cause: error });
  }
}

export async function listAllUserAccounts(): Promise<AccountUser[]> {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.id));
    return rows.map(toAccountUser);
  } catch (error) {
    console.error('Database list users failed:', error);
    throw new Error('Erro ao consultar contas de acesso.', { cause: error });
  }
}

export async function updateUserAccountByAdmin(
  targetUserId: number,
  actorUserId: number,
  updates: { role?: UserRole; active?: boolean; name?: string }
): Promise<AccountUser> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    const existing = rows[0];
    if (!existing) {
      throw new DomainError(404, 'Conta de usuário não encontrada.');
    }

    const nextRole = updates.role ?? normalizeUserRole(existing.role);
    const nextActive = updates.active !== undefined ? updates.active : existing.active;
    const nextName = updates.name !== undefined && updates.name.trim() ? updates.name.trim() : existing.name;

    if (targetUserId === actorUserId && (!nextActive || nextRole !== 'admin')) {
      throw new DomainError(400, 'Você não pode desativar ou remover seu próprio perfil de administrador.');
    }

    if (normalizeUserRole(existing.role) === 'admin' && (!nextActive || nextRole !== 'admin')) {
      const otherAdmins = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.active, true), ne(users.id, targetUserId)));
      if ((otherAdmins[0]?.count ?? 0) === 0) {
        throw new DomainError(409, 'O sistema precisa manter pelo menos um administrador ativo.');
      }
    }

    const updated = await db
      .update(users)
      .set({
        role: nextRole,
        active: nextActive,
        name: nextName,
      })
      .where(eq(users.id, targetUserId))
      .returning();

    return toAccountUser(updated[0]);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database update user failed:', error);
    throw new Error('Erro ao atualizar conta de usuário.', { cause: error });
  }
}

/**
 * Exclui uma conta de usuário (somente admin, verificado na rota).
 *
 * Proteções:
 * - ninguém exclui a própria conta;
 * - o último administrador ativo não pode ser excluído;
 * - bulletins.user_id tem ON DELETE CASCADE, então excluir um usuário apaga
 *   os boletins (e os deslocamentos) dele: se houver boletins, a exclusão só
 *   acontece com confirmDeleteBulletins=true; sem isso, retorna 409 com
 *   bulletinCount para a interface pedir uma confirmação explícita.
 *
 * A auditoria é gravada na mesma transação, antes da exclusão; audit_logs
 * não tem FK para users, então o registro sobrevive à conta excluída.
 * Solicitações/tokens de recuperação somem por cascade.
 */
export async function deleteUserAccountByAdmin(
  targetUserId: number,
  actor: UserRow,
  confirmDeleteBulletins: boolean
): Promise<{ user: AccountUser; bulletinCount: number }> {
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1)
        .for('update');
      const target = rows[0];
      if (!target) {
        throw new DomainError(404, 'Conta de usuário não encontrada.');
      }
      if (target.id === actor.id) {
        throw new DomainError(400, 'Você não pode excluir a sua própria conta.');
      }

      const targetRole = normalizeUserRole(target.role);
      if (targetRole === 'admin' && target.active) {
        const otherAdmins = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(
            and(eq(users.role, 'admin'), eq(users.active, true), ne(users.id, targetUserId))
          );
        if ((otherAdmins[0]?.count ?? 0) === 0) {
          throw new DomainError(
            409,
            'O sistema precisa manter pelo menos um administrador ativo. ' +
              'Promova outra conta a administrador antes de excluir esta.'
          );
        }
      }

      const bulletinRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(bulletins)
        .where(eq(bulletins.userId, targetUserId));
      const bulletinCount = bulletinRows[0]?.count ?? 0;
      if (bulletinCount > 0 && !confirmDeleteBulletins) {
        throw new DomainError(
          409,
          `Esta conta possui ${bulletinCount} boletim(ns) que serão apagados junto com ela. ` +
            'Confirme a exclusão dos boletins para continuar.',
          { bulletinCount }
        );
      }

      await writeAuditLog(tx, {
        entityType: 'user',
        entityId: String(target.id),
        action: 'delete_user',
        actor,
        details:
          `Conta excluída: ${target.name || target.email} (login ${target.email}, ` +
          `papel ${targetRole}). Boletins apagados junto: ${bulletinCount}.`,
      });

      await tx.delete(users).where(eq(users.id, targetUserId));

      return { user: toAccountUser(target), bulletinCount };
    });
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database delete user failed:', error);
    throw new Error('Erro ao excluir conta de usuário.', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Recuperação de senha (esqueci minha senha)
// ---------------------------------------------------------------------------

let passwordRecoverySchemaPromise: Promise<boolean> | null = null;

/**
 * Quando o DDL roda pela conexão administrativa, as tabelas/sequences novas
 * nascem pertencentes ao admin; concede ao usuário de runtime (SQL_USER) o
 * acesso de leitura/escrita para o app conseguir usá-las. Best-effort por
 * instrução: em instalações mistas (tabela antiga criada pelo runtime) um
 * GRANT pode falhar sem que isso signifique falta de acesso. Sem credenciais
 * administrativas, nada a conceder (o runtime criou os próprios objetos).
 */
/** Código SQLSTATE de um erro do pg (ex.: '42501' = insufficient_privilege). */
function pgErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

async function grantRuntimeAccess(
  tables: string[],
  sequences: string[],
  schemas: string[] = []
): Promise<void> {
  if (!hasAdminDbCredentials()) return;
  const runtimeUser = process.env['SQL_USER']?.trim() || '';
  if (!runtimeUser || runtimeUser === process.env['SQL_ADMIN_USER']?.trim()) return;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(runtimeUser)) {
    console.warn(
      'SQL_USER fora do formato esperado para GRANT automático; ' +
        'conceda manualmente SELECT/INSERT/UPDATE/DELETE ao usuário de runtime nas tabelas novas.'
    );
    return;
  }
  const statements = [
    ...schemas.map((schema) => `GRANT USAGE ON SCHEMA ${schema} TO "${runtimeUser}"`),
    ...tables.map(
      (table) => `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${table} TO "${runtimeUser}"`
    ),
    ...sequences.map(
      (sequence) => `GRANT USAGE, SELECT ON SEQUENCE ${sequence} TO "${runtimeUser}"`
    ),
  ];
  for (const statement of statements) {
    try {
      await executeDdl([statement]);
    } catch (error) {
      console.warn(
        'Aviso: não foi possível conceder acesso ao usuário de runtime ' +
          `(${statement.split(' ON ')[1] ?? 'objeto desconhecido'}). ` +
          'Se o app falhar por permissão, conceda o GRANT manualmente:',
        error instanceof Error ? error.message : error
      );
    }
  }
}

/**
 * Garante as colunas/tabelas de recuperação de senha de forma idempotente,
 * já que o projeto não usa migrations. O DDL roda pela conexão administrativa
 * (SQL_ADMIN_USER/SQL_ADMIN_PASSWORD) quando disponível, pois o usuário de
 * runtime não é owner de users nem tem DDL no schema public em produção.
 * Nunca lança: em caso de falha, loga um erro claro e retorna false para o
 * servidor continuar de pé (as rotas de recuperação falharão de forma
 * genérica até o schema existir).
 */
/**
 * Lista os objetos de recuperação de senha que ainda não existem (colunas de
 * users e tabelas password_reset_* no schema public), via information_schema
 * pela conexão de runtime. Lança se a própria verificação falhar.
 */
async function findMissingPasswordRecoveryObjects(): Promise<string[]> {
  const columnRows = await queryRuntime<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users'
        AND column_name IN ('recovery_email', 'must_change_password')`
  );
  const tableRows = await queryRuntime<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('password_reset_requests', 'password_reset_tokens')`
  );
  const present = new Set([
    ...columnRows.map((row) => `users.${row.column_name}`),
    ...tableRows.map((row) => row.table_name),
  ]);
  return [
    'users.recovery_email',
    'users.must_change_password',
    'password_reset_requests',
    'password_reset_tokens',
  ].filter((name) => !present.has(name));
}

export function ensurePasswordRecoverySchema(): Promise<boolean> {
  if (!passwordRecoverySchemaPromise) {
    passwordRecoverySchemaPromise = (async () => {
      try {
        await executeDdl([
          `ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_email text NOT NULL DEFAULT ''`,
          `ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false`,
          `CREATE TABLE IF NOT EXISTS password_reset_requests (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status text NOT NULL DEFAULT 'pendente',
            created_at text NOT NULL,
            resolved_at text NOT NULL DEFAULT '',
            resolved_by_user_id integer
          )`,
          `CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash text NOT NULL UNIQUE,
            expires_at text NOT NULL,
            used_at text NOT NULL DEFAULT '',
            created_at text NOT NULL
          )`,
          `CREATE INDEX IF NOT EXISTS idx_password_reset_requests_status ON password_reset_requests (status, created_at)`,
          `CREATE INDEX IF NOT EXISTS idx_password_reset_requests_user ON password_reset_requests (user_id, status)`,
          `CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens (user_id, used_at)`,
        ]);
        await grantRuntimeAccess(
          ['users', 'password_reset_requests', 'password_reset_tokens'],
          ['password_reset_requests_id_seq', 'password_reset_tokens_id_seq']
        );
        return true;
      } catch (error) {
        // Sem permissão de DDL (42501), mas com colunas/tabelas já criadas
        // (caso de produção, onde o fluxo já funciona), não há o que
        // corrigir: sucesso silencioso, sem log de erro a cada subida.
        if (pgErrorCode(error) === '42501') {
          const missing = await findMissingPasswordRecoveryObjects().catch(() => null);
          if (missing !== null && missing.length === 0) {
            return true;
          }
          if (missing !== null && missing.length > 0) {
            console.error(
              'Schema de recuperação de senha incompleto e sem permissão de DDL (42501) ' +
                `para criar o que falta: ${missing.join(', ')}. ` +
                'O servidor continua no ar, mas a recuperação de senha ficará indisponível até isso ser corrigido.'
            );
            passwordRecoverySchemaPromise = null;
            return false;
          }
        }
        console.error(
          'Falha ao garantir o schema de recuperação de senha (colunas/tabelas). ' +
            'O servidor continua no ar, mas a recuperação de senha ficará indisponível até isso ser corrigido:',
          error
        );
        // Permite tentar de novo na próxima chamada.
        passwordRecoverySchemaPromise = null;
        return false;
      }
    })();
  }
  return passwordRecoverySchemaPromise;
}

/** Cria (ou reaproveita) uma solicitação pendente de redefinição para o usuário. */
export async function createPasswordResetRequest(userId: number): Promise<void> {
  const existing = await db
    .select({ id: passwordResetRequests.id })
    .from(passwordResetRequests)
    .where(
      and(
        eq(passwordResetRequests.userId, userId),
        eq(passwordResetRequests.status, 'pendente')
      )
    )
    .limit(1);
  if (existing[0]) return;
  await db.insert(passwordResetRequests).values({
    userId,
    status: 'pendente',
    createdAt: new Date().toISOString(),
  });
}

export async function listPendingPasswordResetRequests(): Promise<PasswordResetRequestItem[]> {
  const rows = await db
    .select({
      id: passwordResetRequests.id,
      userId: passwordResetRequests.userId,
      status: passwordResetRequests.status,
      createdAt: passwordResetRequests.createdAt,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(passwordResetRequests)
    .innerJoin(users, eq(passwordResetRequests.userId, users.id))
    .where(eq(passwordResetRequests.status, 'pendente'))
    .orderBy(asc(passwordResetRequests.createdAt));
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    name: row.name || row.email,
    email: row.email,
    role: normalizeUserRole(row.role),
    status: row.status,
    createdAt: row.createdAt,
  }));
}

async function getPendingResetRequestWithUser(
  tx: Pick<typeof db, 'select'>,
  requestId: number
) {
  const rows = await tx
    .select({ request: passwordResetRequests, user: users })
    .from(passwordResetRequests)
    .innerJoin(users, eq(passwordResetRequests.userId, users.id))
    .where(eq(passwordResetRequests.id, requestId))
    .limit(1);
  const found = rows[0];
  if (!found) {
    throw new DomainError(404, 'Solicitação de redefinição não encontrada.');
  }
  if (found.request.status !== 'pendente') {
    throw new DomainError(409, 'Esta solicitação já foi resolvida.');
  }
  return found;
}

/**
 * Aprova a solicitação aplicando a senha temporária (já com hash) e forçando
 * a troca no próximo login. Retorna os dados do usuário atendido.
 */
export async function approvePasswordResetRequest(
  requestId: number,
  actor: UserRow,
  temporaryPasswordHash: string
): Promise<AccountUser> {
  return db.transaction(async (tx) => {
    const { user: target } = await getPendingResetRequestWithUser(tx, requestId);
    const now = new Date().toISOString();
    const updated = await tx
      .update(users)
      .set({ passwordHash: temporaryPasswordHash, mustChangePassword: true })
      .where(eq(users.id, target.id))
      .returning();
    await tx
      .update(passwordResetRequests)
      .set({ status: 'aprovada', resolvedAt: now, resolvedByUserId: actor.id })
      .where(eq(passwordResetRequests.id, requestId));
    await writeAuditLog(tx, {
      entityType: 'user',
      entityId: String(target.id),
      action: 'approve_password_reset_request',
      actor,
      details: `Solicitação de redefinição de senha de ${target.email} aprovada com senha temporária.`,
      createdAt: now,
    });
    return toAccountUser(updated[0]);
  });
}

export async function rejectPasswordResetRequest(
  requestId: number,
  actor: UserRow
): Promise<void> {
  await db.transaction(async (tx) => {
    const { user: target } = await getPendingResetRequestWithUser(tx, requestId);
    const now = new Date().toISOString();
    await tx
      .update(passwordResetRequests)
      .set({ status: 'recusada', resolvedAt: now, resolvedByUserId: actor.id })
      .where(eq(passwordResetRequests.id, requestId));
    await writeAuditLog(tx, {
      entityType: 'user',
      entityId: String(target.id),
      action: 'reject_password_reset_request',
      actor,
      details: `Solicitação de redefinição de senha de ${target.email} recusada.`,
      createdAt: now,
    });
  });
}

/**
 * Grava um novo token de redefinição (somente o hash) e invalida os
 * anteriores ainda não usados do mesmo usuário.
 */
export async function createPasswordResetToken(
  userId: number,
  tokenHash: string,
  expiresAtIso: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(eq(passwordResetTokens.userId, userId), eq(passwordResetTokens.usedAt, ''))
      );
    await tx.insert(passwordResetTokens).values({
      userId,
      tokenHash,
      expiresAt: expiresAtIso,
      usedAt: '',
      createdAt: now,
    });
  });
}

/** Invalida um token específico (ex.: quando o e-mail não pôde ser enviado). */
export async function invalidatePasswordResetToken(tokenHash: string): Promise<void> {
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date().toISOString() })
    .where(
      and(eq(passwordResetTokens.tokenHash, tokenHash), eq(passwordResetTokens.usedAt, ''))
    );
}

/**
 * Consome o token (pelo hash), troca a senha e invalida os demais tokens.
 * Qualquer problema com o token gera o mesmo erro genérico.
 */
export async function consumePasswordResetToken(
  tokenHash: string,
  newPasswordHash: string
): Promise<void> {
  const invalid = new DomainError(
    400,
    'Link de redefinição inválido ou expirado. Solicite um novo link.'
  );
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ token: passwordResetTokens, user: users })
      .from(passwordResetTokens)
      .innerJoin(users, eq(passwordResetTokens.userId, users.id))
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);
    const found = rows[0];
    const now = new Date();
    if (
      !found ||
      found.token.usedAt ||
      !found.user.active ||
      new Date(found.token.expiresAt).getTime() <= now.getTime()
    ) {
      throw invalid;
    }
    const nowIso = now.toISOString();
    await tx
      .update(users)
      .set({ passwordHash: newPasswordHash, mustChangePassword: false })
      .where(eq(users.id, found.user.id));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: nowIso })
      .where(
        and(
          eq(passwordResetTokens.userId, found.user.id),
          eq(passwordResetTokens.usedAt, '')
        )
      );
    await writeAuditLog(tx, {
      entityType: 'user',
      entityId: String(found.user.id),
      action: 'reset_password_with_token',
      actor: found.user,
      details: 'Senha redefinida pelo link de recuperação enviado por e-mail.',
      createdAt: nowIso,
    });
  });
}

/** Troca a própria senha (usuário autenticado) e limpa a troca obrigatória. */
export async function changeOwnPassword(
  user: UserRow,
  newPasswordHash: string
): Promise<AccountUser> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({ passwordHash: newPasswordHash, mustChangePassword: false })
      .where(eq(users.id, user.id))
      .returning();
    await writeAuditLog(tx, {
      entityType: 'user',
      entityId: String(user.id),
      action: 'change_own_password',
      actor: user,
      details: 'Usuário trocou a própria senha.',
    });
    return toAccountUser(updated[0]);
  });
}

export async function updateRecoveryEmail(
  user: UserRow,
  recoveryEmail: string
): Promise<AccountUser> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(users)
      .set({ recoveryEmail })
      .where(eq(users.id, user.id))
      .returning();
    await writeAuditLog(tx, {
      entityType: 'user',
      entityId: String(user.id),
      action: 'update_recovery_email',
      actor: user,
      details: recoveryEmail
        ? 'E-mail de recuperação de senha cadastrado/atualizado.'
        : 'E-mail de recuperação de senha removido.',
    });
    return toAccountUser(updated[0]);
  });
}

export async function listBulletinsForUser(user: UserRow) {
  try {
    const query = isFleetSupervisor(user)
      ? db
          .select()
          .from(bulletins)
          .orderBy(desc(bulletins.date), desc(bulletins.updatedAt))
      : db
          .select()
          .from(bulletins)
          .where(eq(bulletins.userId, user.id))
          .orderBy(desc(bulletins.date), desc(bulletins.updatedAt));

    const rows = await query;
    return rows.map((r) => rowToBulletin(r));
  } catch (error) {
    console.error('Database list bulletins failed:', error);
    throw new Error('Erro ao consultar boletins no banco de dados.', { cause: error });
  }
}

export async function getBulletinWithTripsForUser(user: UserRow, bulletinId: string) {
  try {
    const condition = isFleetSupervisor(user)
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const found = await db.select().from(bulletins).where(condition).limit(1);

    if (!found[0]) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão de acesso.');
    }

    const tripRows = await db
      .select()
      .from(trips)
      .where(eq(trips.bulletinId, bulletinId))
      .orderBy(asc(trips.orderIndex), asc(trips.createdAt));

    return {
      bulletin: rowToBulletin(found[0]),
      trips: tripRows.map((t) => rowToTrip(t)),
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database get bulletin failed:', error);
    throw new Error('Erro ao consultar boletim no banco de dados.', { cause: error });
  }
}

export async function createBulletinWithTrips(
  user: UserRow,
  payload: SanitizedBulletinPayload,
  initialTrips: SanitizedTripPayload[]
) {
  try {
    const now = new Date().toISOString();
    const id = generateId('bdt');
    const canApproveFleet = isFleetSupervisor(user);
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(bulletins)
        .values({
          id,
          userId: user.id,
          bulletinNumber: payload.bulletinNumber,
          date: payload.date,
          status: 'rascunho',
          plate: payload.plate,
          model: payload.model,
          color: payload.color,
          year: payload.year,
          currentKm: payload.currentKm,
          driverName: actorName,
          sector: payload.sector,
          fuelInitial: payload.fuelInitial,
          fuelFinal: payload.fuelFinal,
          refueled: payload.refueled,
          refueledLiters: payload.refueledLiters,
          tiresJson: payload.tiresJson,
          checklistJson: payload.checklistJson,
          vehiclePhotosJson: payload.vehiclePhotosJson,
          observations: payload.observations,
          fleetManagerSignature: canApproveFleet ? payload.fleetManagerSignature : '',
          fleetReleased: canApproveFleet ? payload.fleetReleased : 'pendente',
          notReleasedReason: canApproveFleet ? payload.notReleasedReason : '',
          residenceAddress: payload.residenceAddress,
          residenceDepartureTime: payload.residenceDepartureTime,
          residenceDepartureKm: payload.residenceDepartureKm,
          companyArrivalTime: payload.companyArrivalTime,
          companyArrivalKm: payload.companyArrivalKm,
          team: payload.team,
          driverSignature: payload.driverSignature,
          additionalObservations: payload.additionalObservations,
          createdByName: actorName,
          createdByEmail: user.email,
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (initialTrips.length > 0) {
        await tx.insert(trips).values(
          initialTrips.map((t, idx) => ({
            id: generateId('trip'),
            bulletinId: id,
            orderIndex: t.orderIndex || idx + 1,
            destination: t.destination,
            serviceOrderNumber: t.serviceOrderNumber,
            mechanic: t.mechanic,
            departureTime: t.departureTime,
            departureKm: t.departureKm,
            arrivalTime: t.arrivalTime,
            arrivalKm: t.arrivalKm,
            serviceExecuted: t.serviceExecuted,
            nextDepartureTime: t.nextDepartureTime,
            roadConditionSummary: t.roadConditionSummary,
            roadConditionSeverity: t.roadConditionSeverity,
            createdAt: now,
            updatedAt: now,
          }))
        );
      }

      await writeAuditLog(tx, {
        entityType: 'bulletin',
        entityId: id,
        bulletinId: id,
        action: 'create_bulletin',
        actor: user,
        details: `BDT ${payload.bulletinNumber} registrado com ${initialTrips.length} deslocamento(s).`,
        createdAt: now,
      });

      return inserted[0];
    });

    return rowToBulletin(created);
  } catch (error) {
    console.error('Database create bulletin failed:', error);
    throw new Error('Erro ao salvar boletim no banco de dados.', { cause: error });
  }
}

export async function updateBulletinDraftForUser(
  user: UserRow,
  bulletinId: string,
  payload: SanitizedBulletinPayload
) {
  try {
    const canApproveFleet = isFleetSupervisor(user);
    const condition = canApproveFleet
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const existingRows = await db.select().from(bulletins).where(condition).limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão de edição.');
    }

    const wasFinalized = existing.status === 'finalizado';
    if (wasFinalized && !canApproveFleet) {
      throw new DomainError(
        409,
        'Boletins finalizados só podem ser editados por Administrador ou Gestor de Frota.'
      );
    }

    const now = new Date().toISOString();
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    const updated = await db.transaction(async (tx) => {
      const saved = await tx
        .update(bulletins)
        .set({
          bulletinNumber: existing.bulletinNumber,
          date: payload.date || existing.date,
          status: wasFinalized ? 'finalizado' : 'rascunho',
          plate: payload.plate,
          model: payload.model,
          color: payload.color,
          year: payload.year,
          currentKm: payload.currentKm,
          driverName: existing.driverName,
          sector: payload.sector,
          fuelInitial: payload.fuelInitial,
          fuelFinal: payload.fuelFinal,
          refueled: payload.refueled,
          refueledLiters: payload.refueledLiters,
          tiresJson: payload.tiresJson,
          checklistJson: payload.checklistJson,
          vehiclePhotosJson: payload.vehiclePhotosJson,
          observations: payload.observations,
          fleetManagerSignature: canApproveFleet
            ? payload.fleetManagerSignature
            : existing.fleetManagerSignature,
          fleetReleased: canApproveFleet ? payload.fleetReleased : existing.fleetReleased,
          notReleasedReason: canApproveFleet
            ? payload.notReleasedReason
            : existing.notReleasedReason,
          residenceAddress: payload.residenceAddress,
          residenceDepartureTime: payload.residenceDepartureTime,
          residenceDepartureKm: payload.residenceDepartureKm,
          companyArrivalTime: payload.companyArrivalTime,
          companyArrivalKm: payload.companyArrivalKm,
          team: payload.team,
          driverSignature: payload.driverSignature,
          additionalObservations: payload.additionalObservations,
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          updatedAt: now,
        })
        .where(eq(bulletins.id, bulletinId))
        .returning();

      await writeAuditLog(tx, {
        entityType: 'bulletin',
        entityId: bulletinId,
        bulletinId,
        action: wasFinalized ? 'edit_finalized_bulletin' : 'update_bulletin',
        actor: user,
        details: wasFinalized
          ? `BDT finalizado ${existing.bulletinNumber} alterado.`
          : `Rascunho ${existing.bulletinNumber} atualizado.`,
        createdAt: now,
      });

      return saved[0];
    });

    return rowToBulletin(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database update bulletin failed:', error);
    throw new Error('Erro ao atualizar boletim no banco de dados.', { cause: error });
  }
}

export async function finalizeBulletinForUser(
  user: UserRow,
  bulletinId: string,
  payload: Partial<SanitizedBulletinPayload>
) {
  try {
    const canApproveFleet = isFleetSupervisor(user);
    const condition = canApproveFleet
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const existingRows = await db.select().from(bulletins).where(condition).limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão.');
    }
    if (existing.status === 'finalizado') {
      throw new DomainError(409, 'Este boletim já foi finalizado.');
    }

    const now = new Date().toISOString();
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    const updated = await db.transaction(async (tx) => {
      const saved = await tx
        .update(bulletins)
        .set({
          bulletinNumber: existing.bulletinNumber,
          date: payload.date || existing.date,
          status: 'finalizado',
          plate: payload.plate ?? existing.plate,
          model: payload.model ?? existing.model,
          color: payload.color ?? existing.color,
          year: payload.year ?? existing.year,
          currentKm: payload.currentKm ?? existing.currentKm,
          driverName: existing.driverName,
          sector: payload.sector ?? existing.sector,
          fuelInitial: payload.fuelInitial ?? existing.fuelInitial,
          fuelFinal: payload.fuelFinal ?? existing.fuelFinal,
          refueled: payload.refueled ?? existing.refueled,
          refueledLiters: payload.refueledLiters ?? existing.refueledLiters,
          tiresJson: payload.tiresJson ?? existing.tiresJson,
          checklistJson: payload.checklistJson ?? existing.checklistJson,
          vehiclePhotosJson: payload.vehiclePhotosJson ?? existing.vehiclePhotosJson,
          observations: payload.observations ?? existing.observations,
          fleetManagerSignature: canApproveFleet
            ? payload.fleetManagerSignature ?? existing.fleetManagerSignature
            : existing.fleetManagerSignature,
          fleetReleased: canApproveFleet
            ? payload.fleetReleased ?? existing.fleetReleased
            : existing.fleetReleased,
          notReleasedReason: canApproveFleet
            ? payload.notReleasedReason ?? existing.notReleasedReason
            : existing.notReleasedReason,
          residenceAddress: payload.residenceAddress ?? existing.residenceAddress,
          residenceDepartureTime: payload.residenceDepartureTime ?? existing.residenceDepartureTime,
          residenceDepartureKm: payload.residenceDepartureKm ?? existing.residenceDepartureKm,
          companyArrivalTime: payload.companyArrivalTime ?? existing.companyArrivalTime,
          companyArrivalKm: payload.companyArrivalKm ?? existing.companyArrivalKm,
          team: payload.team ?? existing.team,
          driverSignature: payload.driverSignature ?? existing.driverSignature,
          additionalObservations: payload.additionalObservations ?? existing.additionalObservations,
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          updatedAt: now,
        })
        .where(eq(bulletins.id, bulletinId))
        .returning();

      await writeAuditLog(tx, {
        entityType: 'bulletin',
        entityId: bulletinId,
        bulletinId,
        action: 'finalize_bulletin',
        actor: user,
        details: `BDT ${existing.bulletinNumber} finalizado.`,
        createdAt: now,
      });

      return saved[0];
    });

    return rowToBulletin(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database finalize bulletin failed:', error);
    throw new Error('Erro ao finalizar boletim no banco de dados.', { cause: error });
  }
}

export async function deleteBulletinForUser(user: UserRow, bulletinId: string) {
  try {
    const condition = isFleetSupervisor(user)
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const existingRows = await db
      .select({
        id: bulletins.id,
        status: bulletins.status,
        bulletinNumber: bulletins.bulletinNumber,
      })
      .from(bulletins)
      .where(condition)
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão.');
    }
    if (existing.status === 'finalizado') {
      throw new DomainError(409, 'Boletins finalizados não podem ser excluídos.');
    }

    await db.transaction(async (tx) => {
      await tx.delete(bulletins).where(eq(bulletins.id, bulletinId));
      await writeAuditLog(tx, {
        entityType: 'bulletin',
        entityId: bulletinId,
        bulletinId,
        action: 'delete_bulletin',
        actor: user,
        details: `Rascunho ${existing.bulletinNumber} excluído.`,
      });
    });
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database delete bulletin failed:', error);
    throw new Error('Erro ao excluir boletim do banco de dados.', { cause: error });
  }
}

async function assertEditableBulletinAccess(user: UserRow, bulletinId: string) {
  const canApproveFleet = isFleetSupervisor(user);
  const condition = canApproveFleet
    ? eq(bulletins.id, bulletinId)
    : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

  const parentRows = await db
    .select({
      id: bulletins.id,
      status: bulletins.status,
      bulletinNumber: bulletins.bulletinNumber,
    })
    .from(bulletins)
    .where(condition)
    .limit(1);

  const parent = parentRows[0];
  if (!parent) {
    throw new DomainError(404, 'Boletim não encontrado ou sem permissão.');
  }
  if (parent.status === 'finalizado' && !canApproveFleet) {
    throw new DomainError(
      409,
      'Boletim finalizado só permite alterar deslocamentos por Administrador ou Gestor de Frota.'
    );
  }
  return parent;
}

export async function listTripsForUser(user: UserRow, bulletinId: string) {
  try {
    const condition = isFleetSupervisor(user)
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const ownerCheck = await db
      .select({ id: bulletins.id })
      .from(bulletins)
      .where(condition)
      .limit(1);

    if (!ownerCheck[0]) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão.');
    }

    const rows = await db
      .select()
      .from(trips)
      .where(eq(trips.bulletinId, bulletinId))
      .orderBy(asc(trips.orderIndex), asc(trips.createdAt));

    return rows.map((r) => rowToTrip(r));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database list trips failed:', error);
    throw new Error('Erro ao consultar deslocamentos no banco de dados.', { cause: error });
  }
}

export async function createTripForUser(
  user: UserRow,
  bulletinId: string,
  payload: SanitizedTripPayload
) {
  try {
    const parent = await assertEditableBulletinAccess(user, bulletinId);

    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(trips)
      .where(eq(trips.bulletinId, bulletinId));
    const nextOrder = payload.orderIndex || (countRows[0]?.count ?? 0) + 1;

    const now = new Date().toISOString();
    const tripId = generateId('trip');
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    const inserted = await db.transaction(async (tx) => {
      const created = await tx
        .insert(trips)
        .values({
          id: tripId,
          bulletinId,
          orderIndex: nextOrder,
          destination: payload.destination,
          serviceOrderNumber: payload.serviceOrderNumber,
          mechanic: payload.mechanic,
          departureTime: payload.departureTime,
          departureKm: payload.departureKm,
          arrivalTime: payload.arrivalTime,
          arrivalKm: payload.arrivalKm,
          serviceExecuted: payload.serviceExecuted,
          nextDepartureTime: payload.nextDepartureTime,
          roadConditionSummary: payload.roadConditionSummary,
          roadConditionSeverity: payload.roadConditionSeverity,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx
        .update(bulletins)
        .set({
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          updatedAt: now,
        })
        .where(eq(bulletins.id, bulletinId));

      await writeAuditLog(tx, {
        entityType: 'trip',
        entityId: tripId,
        bulletinId,
        action: parent.status === 'finalizado' ? 'edit_finalized_trip_create' : 'create_trip',
        actor: user,
        details: `Deslocamento "${payload.destination}" adicionado ao BDT ${parent.bulletinNumber}.`,
        createdAt: now,
      });

      return created[0];
    });

    return rowToTrip(inserted);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database create trip failed:', error);
    throw new Error('Erro ao salvar deslocamento no banco de dados.', { cause: error });
  }
}

export async function updateTripForUser(
  user: UserRow,
  bulletinId: string,
  tripId: string,
  payload: Partial<SanitizedTripPayload>
) {
  try {
    const parent = await assertEditableBulletinAccess(user, bulletinId);

    const existingRows = await db
      .select()
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Deslocamento não encontrado.');
    }

    const now = new Date().toISOString();
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    const updated = await db.transaction(async (tx) => {
      const saved = await tx
        .update(trips)
        .set({
          orderIndex: payload.orderIndex ?? existing.orderIndex,
          destination: payload.destination ?? existing.destination,
          serviceOrderNumber: payload.serviceOrderNumber ?? existing.serviceOrderNumber,
          mechanic: payload.mechanic ?? existing.mechanic,
          departureTime: payload.departureTime ?? existing.departureTime,
          departureKm: payload.departureKm ?? existing.departureKm,
          arrivalTime: payload.arrivalTime ?? existing.arrivalTime,
          arrivalKm: payload.arrivalKm ?? existing.arrivalKm,
          serviceExecuted: payload.serviceExecuted ?? existing.serviceExecuted,
          nextDepartureTime: payload.nextDepartureTime ?? existing.nextDepartureTime,
          roadConditionSummary: payload.roadConditionSummary ?? existing.roadConditionSummary,
          roadConditionSeverity: payload.roadConditionSeverity ?? existing.roadConditionSeverity,
          updatedAt: now,
        })
        .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)))
        .returning();

      await tx
        .update(bulletins)
        .set({
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          updatedAt: now,
        })
        .where(eq(bulletins.id, bulletinId));

      await writeAuditLog(tx, {
        entityType: 'trip',
        entityId: tripId,
        bulletinId,
        action: parent.status === 'finalizado' ? 'edit_finalized_trip_update' : 'update_trip',
        actor: user,
        details: `Deslocamento "${payload.destination ?? existing.destination}" atualizado no BDT ${parent.bulletinNumber}.`,
        createdAt: now,
      });

      return saved[0];
    });

    return rowToTrip(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database update trip failed:', error);
    throw new Error('Erro ao atualizar deslocamento no banco de dados.', { cause: error });
  }
}

export async function deleteTripForUser(user: UserRow, bulletinId: string, tripId: string) {
  try {
    const parent = await assertEditableBulletinAccess(user, bulletinId);

    const existingRows = await db
      .select({ id: trips.id, destination: trips.destination })
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Deslocamento não encontrado.');
    }

    const now = new Date().toISOString();
    const actorName = user.name || user.email;
    const actorRole = normalizeUserRole(user.role);

    await db.transaction(async (tx) => {
      await tx
        .delete(trips)
        .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)));

      await tx
        .update(bulletins)
        .set({
          updatedByName: actorName,
          updatedByEmail: user.email,
          updatedByRole: actorRole,
          updatedAt: now,
        })
        .where(eq(bulletins.id, bulletinId));

      await writeAuditLog(tx, {
        entityType: 'trip',
        entityId: tripId,
        bulletinId,
        action: parent.status === 'finalizado' ? 'edit_finalized_trip_delete' : 'delete_trip',
        actor: user,
        details: `Deslocamento "${existing.destination}" removido do BDT ${parent.bulletinNumber}.`,
        createdAt: now,
      });
    });
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database delete trip failed:', error);
    throw new Error('Erro ao excluir deslocamento do banco de dados.', { cause: error });
  }
}

export async function listBulletinAuditLogsForUser(
  user: UserRow,
  bulletinId: string
): Promise<AuditLogEntry[]> {
  try {
    const condition = isFleetSupervisor(user)
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const allowed = await db
      .select({ id: bulletins.id })
      .from(bulletins)
      .where(condition)
      .limit(1);

    if (!allowed[0]) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão de acesso.');
    }

    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.bulletinId, bulletinId))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id));

    return rows.map(rowToAuditLog);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database list audit logs failed:', error);
    throw new Error('Erro ao consultar histórico de alterações no banco de dados.', {
      cause: error,
    });
  }
}

export async function queryAdminBulletinsReport(
  filters: AdminReportFilters
): Promise<AdminReportResponse> {
  try {
    const conditions: SQL[] = [];

    if (filters.plate) {
      conditions.push(ilike(bulletins.plate, `%${filters.plate}%`));
    }
    if (filters.startDate) {
      conditions.push(gte(bulletins.date, filters.startDate));
    }
    if (filters.endDate) {
      conditions.push(lte(bulletins.date, filters.endDate));
    }
    if (filters.driverName) {
      conditions.push(ilike(bulletins.driverName, `%${filters.driverName}%`));
    }
    if (filters.status === 'rascunho' || filters.status === 'finalizado') {
      conditions.push(eq(bulletins.status, filters.status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const matchedBulletins = await db
      .select()
      .from(bulletins)
      .where(whereClause)
      .orderBy(desc(bulletins.date), desc(bulletins.updatedAt));

    const bulletinIds = matchedBulletins.map((b) => b.id);
    const tripsMap = new Map<string, ReturnType<typeof rowToTrip>[]>();

    if (bulletinIds.length > 0) {
      const tripRows = await db
        .select()
        .from(trips)
        .where(inArray(trips.bulletinId, bulletinIds))
        .orderBy(asc(trips.orderIndex), asc(trips.createdAt));

      for (const row of tripRows) {
        const mapped = rowToTrip(row);
        const list = tripsMap.get(row.bulletinId);
        if (list) {
          list.push(mapped);
        } else {
          tripsMap.set(row.bulletinId, [mapped]);
        }
      }
    }

    let totalTrips = 0;
    let totalDistanceKm = 0;
    let totalDamages = 0;
    let finalizedCount = 0;
    let draftCount = 0;
    let releasedCount = 0;
    let notReleasedCount = 0;
    let pendingReleaseCount = 0;

    const items: AdminReportBulletinItem[] = matchedBulletins.map((row) => {
      const bulletin = rowToBulletin(row);
      const itemTrips = tripsMap.get(row.id) ?? [];

      const distanceKm = itemTrips.reduce((sum, t) => {
        if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
          return sum + (t.arrivalKm - t.departureKm);
        }
        return sum;
      }, 0);

      const damageCount =
        Object.values(bulletin.checklist).filter((v) => v === 'A').length +
        Object.values(bulletin.tires).filter((v) => v === 'A').length;

      totalTrips += itemTrips.length;
      totalDistanceKm += distanceKm;
      totalDamages += damageCount;

      if (bulletin.status === 'finalizado') finalizedCount += 1;
      else draftCount += 1;

      if (bulletin.fleetReleased === 'liberado') releasedCount += 1;
      else if (bulletin.fleetReleased === 'nao_liberado') notReleasedCount += 1;
      else pendingReleaseCount += 1;

      return {
        bulletin,
        trips: itemTrips,
        distanceKm,
        damageCount,
      };
    });

    return {
      filters,
      generatedAt: new Date().toISOString(),
      items,
      summary: {
        totalBulletins: items.length,
        totalTrips,
        totalDistanceKm,
        totalDamages,
        finalizedCount,
        draftCount,
        releasedCount,
        notReleasedCount,
        pendingReleaseCount,
      },
    };
  } catch (error) {
    console.error('Database admin report query failed:', error);
    throw new Error('Erro ao gerar relatório filtrado de boletins no banco de dados.', {
      cause: error,
    });
  }
}

function compareTimeStrings(a: string, b: string): number {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta && !tb) return 0;
  if (!ta) return 1;
  if (!tb) return -1;
  return ta.localeCompare(tb);
}

export async function queryDailyVehicleTripsDashboard(
  user: UserRow,
  dateIso: string
): Promise<DailyVehicleDashboardResponse> {
  try {
    const canSeeFleet = isFleetSupervisor(user);
    const whereClause = canSeeFleet
      ? eq(bulletins.date, dateIso)
      : and(eq(bulletins.date, dateIso), eq(bulletins.userId, user.id));

    const matchedBulletins = await db
      .select()
      .from(bulletins)
      .where(whereClause)
      .orderBy(asc(bulletins.plate), desc(bulletins.updatedAt));

    const bulletinIds = matchedBulletins.map((b) => b.id);
    const tripsMap = new Map<string, ReturnType<typeof rowToTrip>[]>();

    if (bulletinIds.length > 0) {
      const tripRows = await db
        .select()
        .from(trips)
        .where(inArray(trips.bulletinId, bulletinIds))
        .orderBy(asc(trips.orderIndex), asc(trips.createdAt));

      for (const row of tripRows) {
        const mapped = rowToTrip(row);
        const list = tripsMap.get(row.bulletinId);
        if (list) {
          list.push(mapped);
        } else {
          tripsMap.set(row.bulletinId, [mapped]);
        }
      }
    }

    const vehicleMap = new Map<
      string,
      {
        group: DailyVehicleGroup;
        driverSet: Set<string>;
        sectorSet: Set<string>;
      }
    >();
    const globalDriverSet = new Set<string>();
    let totalTrips = 0;
    let totalDistanceKm = 0;
    let finalizedCount = 0;
    let draftCount = 0;

    for (const row of matchedBulletins) {
      const bulletin = rowToBulletin(row);
      const itemTrips = tripsMap.get(row.id) ?? [];

      const bDistanceKm = itemTrips.reduce((sum, t) => {
        if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
          return sum + (t.arrivalKm - t.departureKm);
        }
        return sum;
      }, 0);

      const bDamageCount =
        Object.values(bulletin.checklist).filter((v) => v === 'A').length +
        Object.values(bulletin.tires).filter((v) => v === 'A').length;

      totalTrips += itemTrips.length;
      totalDistanceKm += bDistanceKm;
      if (bulletin.status === 'finalizado') finalizedCount += 1;
      else draftCount += 1;

      const driverLabel = (bulletin.driverName || '').trim();
      if (driverLabel) {
        globalDriverSet.add(driverLabel);
      }

      const cleanPlate = (bulletin.plate || '').trim().toUpperCase();
      const vehicleKey = cleanPlate ? `PLATE:${cleanPlate}` : `DRAFT:${bulletin.id}`;

      let entry = vehicleMap.get(vehicleKey);
      if (!entry) {
        entry = {
          group: {
            vehicleKey,
            plate: cleanPlate || 'Sem placa',
            model: (bulletin.model || '').trim(),
            color: (bulletin.color || '').trim(),
            year: (bulletin.year || '').trim(),
            currentKm: bulletin.currentKm,
            fuelInitial: bulletin.fuelInitial,
            fuelFinal: bulletin.fuelFinal,
            totalRefueledLiters: bulletin.refueled ? bulletin.refueledLiters : 0,
            drivers: [],
            sectors: [],
            bulletinCount: 0,
            finalizedCount: 0,
            draftCount: 0,
            tripCount: 0,
            totalDistanceKm: 0,
            damageCount: 0,
            firstDepartureTime: '',
            lastArrivalTime: '',
            bulletins: [],
            trips: [],
          },
          driverSet: new Set<string>(),
          sectorSet: new Set<string>(),
        };
        vehicleMap.set(vehicleKey, entry);
      } else {
        if (!entry.group.model && bulletin.model) entry.group.model = bulletin.model.trim();
        if (!entry.group.color && bulletin.color) entry.group.color = bulletin.color.trim();
        if (!entry.group.year && bulletin.year) entry.group.year = bulletin.year.trim();
        entry.group.currentKm = Math.max(entry.group.currentKm, bulletin.currentKm);
        entry.group.fuelFinal = bulletin.fuelFinal;
        if (bulletin.refueled) {
          entry.group.totalRefueledLiters += bulletin.refueledLiters;
        }
      }

      if (driverLabel) entry.driverSet.add(driverLabel);
      const sectorLabel = (bulletin.sector || '').trim();
      if (sectorLabel) entry.sectorSet.add(sectorLabel);

      entry.group.bulletinCount += 1;
      if (bulletin.status === 'finalizado') entry.group.finalizedCount += 1;
      else entry.group.draftCount += 1;

      entry.group.tripCount += itemTrips.length;
      entry.group.totalDistanceKm += bDistanceKm;
      entry.group.damageCount += bDamageCount;

      const bSummary: DailyVehicleBulletinSummary = {
        id: bulletin.id,
        bulletinNumber: bulletin.bulletinNumber,
        date: bulletin.date,
        status: bulletin.status,
        driverName: bulletin.driverName,
        sector: bulletin.sector,
        currentKm: bulletin.currentKm,
        fuelInitial: bulletin.fuelInitial,
        fuelFinal: bulletin.fuelFinal,
        refueled: bulletin.refueled,
        refueledLiters: bulletin.refueledLiters,
        fleetReleased: bulletin.fleetReleased,
        residenceAddress: bulletin.residenceAddress,
        residenceDepartureTime: bulletin.residenceDepartureTime,
        residenceDepartureKm: bulletin.residenceDepartureKm,
        companyArrivalTime: bulletin.companyArrivalTime,
        companyArrivalKm: bulletin.companyArrivalKm,
        tripCount: itemTrips.length,
        distanceKm: bDistanceKm,
        damageCount: bDamageCount,
      };
      entry.group.bulletins.push(bSummary);

      for (const trip of itemTrips) {
        const tripDist =
          trip.arrivalKm > trip.departureKm && trip.departureKm >= 0
            ? trip.arrivalKm - trip.departureKm
            : 0;
        const enrichedTrip: DailyVehicleTripEntry = {
          ...trip,
          bulletinNumber: bulletin.bulletinNumber,
          bulletinStatus: bulletin.status,
          driverName: bulletin.driverName,
          sector: bulletin.sector,
          plate: cleanPlate || 'Sem placa',
          model: bulletin.model,
          distanceKm: tripDist,
        };
        entry.group.trips.push(enrichedTrip);
      }
    }

    const vehicles: DailyVehicleGroup[] = Array.from(vehicleMap.values())
      .map(({ group, driverSet, sectorSet }) => {
        const sortedTrips = [...group.trips].sort((a, b) => {
          const timeCmp = compareTimeStrings(a.departureTime, b.departureTime);
          if (timeCmp !== 0) return timeCmp;
          return a.orderIndex - b.orderIndex;
        });

        const depTimes = sortedTrips
          .map((t) => t.departureTime.trim())
          .filter(Boolean)
          .sort();
        const arrTimes = sortedTrips
          .map((t) => (t.arrivalTime || t.nextDepartureTime || '').trim())
          .filter(Boolean)
          .sort();

        return {
          ...group,
          drivers: Array.from(driverSet),
          sectors: Array.from(sectorSet),
          firstDepartureTime: depTimes[0] || '',
          lastArrivalTime: arrTimes[arrTimes.length - 1] || '',
          trips: sortedTrips,
        };
      })
      .sort((a, b) => {
        if (b.tripCount !== a.tripCount) return b.tripCount - a.tripCount;
        return a.plate.localeCompare(b.plate);
      });

    return {
      date: dateIso,
      scope: canSeeFleet ? 'all' : 'own',
      generatedAt: new Date().toISOString(),
      summary: {
        activeVehiclesCount: vehicles.length,
        totalBulletins: matchedBulletins.length,
        totalTrips,
        totalDistanceKm,
        activeDriversCount: globalDriverSet.size,
        finalizedCount,
        draftCount,
      },
      vehicles,
    };
  } catch (error) {
    console.error('Database daily vehicle dashboard query failed:', error);
    throw new Error('Erro ao consultar o painel diário de deslocamentos por veículo.', {
      cause: error,
    });
  }
}

function assertAdminRole(user: UserRow): void {
  if (normalizeUserRole(user.role) !== 'admin') {
    throw new DomainError(403, 'Acesso restrito a administradores.');
  }
}

function parseIsoTimestampMs(primary: unknown, secondary?: unknown): number {
  for (const candidate of [primary, secondary]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const parsed = Date.parse(candidate);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

function buildVehiclesCatalog(bulletinsList: BackupBulletinRecord[]): BackupVehicleRecord[] {
  const byPlate = new Map<string, BackupVehicleRecord>();

  for (const b of bulletinsList) {
    const plate = (b.plate || '').trim().toUpperCase();
    if (!plate) continue;
    const existing = byPlate.get(plate);
    const bDate = b.date || '';
    const km = Number(b.currentKm) || 0;

    if (!existing) {
      byPlate.set(plate, {
        id: `veh_${plate.replace(/[^A-Z0-9]/g, '') || 'SEMPLACA'}`,
        plate,
        model: b.model || '',
        color: b.color || '',
        year: b.year || '',
        lastKm: km,
        lastDate: bDate,
        bulletinCount: 1,
      });
    } else {
      existing.bulletinCount += 1;
      if (bDate >= existing.lastDate) {
        existing.lastDate = bDate;
        existing.lastKm = Math.max(existing.lastKm, km);
        if (b.model) existing.model = b.model;
        if (b.color) existing.color = b.color;
        if (b.year) existing.year = b.year;
      }
    }
  }

  return Array.from(byPlate.values()).sort((a, b) => a.plate.localeCompare(b.plate));
}

export interface FullSystemSnapshot {
  users: BackupUserRecord[];
  bulletins: BackupBulletinRecord[];
  trips: BulletinTrip[];
  vehicles: BackupVehicleRecord[];
  auditLogs: AuditLogEntry[];
}

/**
 * Coleta o snapshot completo sem ator humano (usado pelo backup automático
 * do servidor). Não grava auditoria: audit_logs exige um ator real e o
 * agendador não deve inventar um.
 */
export async function collectFullSystemSnapshot(): Promise<FullSystemSnapshot> {
  try {
    const [userRows, bulletinRows, tripRows, auditRows] = await Promise.all([
      db.select().from(users).orderBy(asc(users.id)),
      db.select().from(bulletins).orderBy(desc(bulletins.date), desc(bulletins.updatedAt)),
      db.select().from(trips).orderBy(asc(trips.bulletinId), asc(trips.orderIndex)),
      db.select().from(auditLogs).orderBy(asc(auditLogs.id)),
    ]);

    const uidByUserId = new Map<number, string>();
    const exportedUsers: BackupUserRecord[] = userRows.map((u) => {
      uidByUserId.set(u.id, u.uid);
      return {
        id: u.id,
        uid: u.uid,
        name: u.name,
        email: u.email,
        role: normalizeUserRole(u.role),
        active: Boolean(u.active),
        recoveryEmail: u.recoveryEmail || '',
        mustChangePassword: Boolean(u.mustChangePassword),
        createdAt: u.createdAt ? u.createdAt.toISOString() : new Date().toISOString(),
      };
    });

    const ownerUidByBulletinId = new Map<string, string>();
    const exportedBulletins: BackupBulletinRecord[] = bulletinRows.map((row) => {
      const ownerUid = uidByUserId.get(row.userId) || String(row.userId);
      ownerUidByBulletinId.set(row.id, ownerUid);
      return {
        ...rowToBulletin(row, ownerUid),
        userId: row.userId,
        ownerUid,
      };
    });

    const exportedTrips: BulletinTrip[] = tripRows.map((row) =>
      rowToTrip(row, ownerUidByBulletinId.get(row.bulletinId) || 'postgres')
    );

    const exportedAuditLogs = auditRows.map(rowToAuditLog);
    const vehicles = buildVehiclesCatalog(exportedBulletins);

    return {
      users: exportedUsers,
      bulletins: exportedBulletins,
      trips: exportedTrips,
      vehicles,
      auditLogs: exportedAuditLogs,
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database export backup snapshot failed:', error);
    throw new Error('Erro ao exportar dados completos do sistema para backup.', {
      cause: error,
    });
  }
}

export async function exportFullSystemSnapshotForAdmin(
  actor: UserRow,
  options?: { recordAudit?: boolean; auditDetails?: string }
): Promise<FullSystemSnapshot> {
  assertAdminRole(actor);
  const snapshot = await collectFullSystemSnapshot();
  if (options?.recordAudit !== false) {
    await writeAuditLog(db, {
      entityType: 'backup',
      entityId: `backup_${Date.now()}`,
      bulletinId: '',
      action: 'export_backup',
      actor,
      details:
        options?.auditDetails ||
        `Exportação completa de backup (${snapshot.bulletins.length} BDTs, ${snapshot.trips.length} deslocamentos, ${snapshot.users.length} contas).`,
    });
  }
  return snapshot;
}

export async function recordBackupAuditEventForAdmin(
  actor: UserRow,
  action: BackupAuditAction,
  details: string,
  entityId?: string
): Promise<void> {
  assertAdminRole(actor);
  try {
    await writeAuditLog(db, {
      entityType: 'backup',
      entityId: entityId || `backup_${Date.now()}`,
      bulletinId: '',
      action,
      actor,
      details: details.slice(0, 500),
    });
  } catch (error) {
    console.error('Database backup audit log failed:', error);
    throw new Error('Erro ao registrar auditoria da operação de backup.', {
      cause: error,
    });
  }
}

function backupUserRecoveryEmail(u: BackupUserRecord): string | undefined {
  if (typeof u.recoveryEmail !== 'string') return undefined;
  const value = u.recoveryEmail.trim().toLowerCase().slice(0, 254);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? value : '';
}

function backupUserMustChangePassword(u: BackupUserRecord): boolean {
  // Backups antigos não têm o campo: usuário recriado nasce com senha
  // inválida (reset-required), então a troca obrigatória é o padrão seguro.
  return typeof u.mustChangePassword === 'boolean' ? u.mustChangePassword : true;
}

export async function importFullSystemSnapshotForAdmin(
  actor: UserRow,
  input: {
    mode: BackupImportMode;
    source: 'file' | 'cloud';
    users: BackupUserRecord[];
    bulletins: BackupBulletinRecord[];
    trips: BulletinTrip[];
    auditLogs: AuditLogEntry[];
    settingsApplied?: boolean;
  }
): Promise<BackupImportResult> {
  assertAdminRole(actor);

  if (input.mode !== 'replace' && input.mode !== 'merge') {
    throw new DomainError(400, 'Modo de importação inválido. Escolha Substituir ou Mesclar.');
  }

  const now = new Date().toISOString();

  try {
    const result = await db.transaction(async (tx) => {
      let usersAdded = 0;
      let usersUpdated = 0;
      let bulletinsAdded = 0;
      let bulletinsUpdated = 0;
      let bulletinsSkippedOlder = 0;
      let tripsAdded = 0;
      let tripsUpdated = 0;
      let tripsSkippedOlder = 0;
      let auditLogsAdded = 0;

      const userIdMap = new Map<number, number>();
      const userUidMap = new Map<string, number>();
      const userEmailMap = new Map<string, number>();

      if (input.mode === 'replace') {
        await tx.delete(trips);
        await tx.delete(bulletins);
        await tx.delete(auditLogs);
        await tx.delete(users).where(ne(users.id, actor.id));

        let actorIncluded = false;
        for (const u of input.users) {
          const normalizedEmail = String(u.email || '').trim().toLowerCase();
          const normalizedUid = String(u.uid || '').trim();
          if (!normalizedEmail || !normalizedUid) continue;

          const isActorMatch =
            normalizedUid === actor.uid || normalizedEmail === actor.email.toLowerCase();

          if (isActorMatch) {
            actorIncluded = true;
            const actorRecoveryEmail = backupUserRecoveryEmail(u);
            await tx
              .update(users)
              .set({
                name: String(u.name || actor.name || actor.email).slice(0, 120),
                role: 'admin',
                active: true,
                ...(actorRecoveryEmail !== undefined
                  ? { recoveryEmail: actorRecoveryEmail }
                  : {}),
              })
              .where(eq(users.id, actor.id));
            userIdMap.set(Number(u.id), actor.id);
            userUidMap.set(normalizedUid, actor.id);
            userEmailMap.set(normalizedEmail, actor.id);
            usersUpdated += 1;
          } else {
            const passwordHash = `reset-required:${randomBytes(32).toString('hex')}`;
            const inserted = await tx
              .insert(users)
              .values({
                uid: normalizedUid,
                name: String(u.name || normalizedEmail).slice(0, 120),
                email: normalizedEmail,
                passwordHash,
                role: normalizeUserRole(u.role),
                active: u.active !== false,
                recoveryEmail: backupUserRecoveryEmail(u) ?? '',
                mustChangePassword: backupUserMustChangePassword(u),
                createdAt: u.createdAt ? new Date(u.createdAt) : new Date(),
              })
              .returning();
            const createdRow = inserted[0];
            if (typeof u.id === 'number') userIdMap.set(u.id, createdRow.id);
            userUidMap.set(createdRow.uid, createdRow.id);
            userEmailMap.set(createdRow.email.toLowerCase(), createdRow.id);
            usersAdded += 1;
          }
        }

        if (!actorIncluded) {
          userIdMap.set(actor.id, actor.id);
          userUidMap.set(actor.uid, actor.id);
          userEmailMap.set(actor.email.toLowerCase(), actor.id);
        }

        const insertedBulletinIds = new Set<string>();
        for (const b of input.bulletins) {
          if (!b?.id) continue;
          const resolvedUserId =
            (typeof b.userId === 'number' ? userIdMap.get(b.userId) : undefined) ??
            (b.ownerUid ? userUidMap.get(b.ownerUid) : undefined) ??
            (b.ownerId ? userUidMap.get(b.ownerId) : undefined) ??
            (b.createdByEmail ? userEmailMap.get(b.createdByEmail.toLowerCase()) : undefined) ??
            actor.id;

          await tx.insert(bulletins).values({
            id: String(b.id).slice(0, 120),
            userId: resolvedUserId,
            bulletinNumber: String(b.bulletinNumber || `BDT-${Date.now()}`).slice(0, 80),
            date: String(b.date || now.slice(0, 10)).slice(0, 20),
            status: b.status === 'finalizado' ? 'finalizado' : 'rascunho',
            plate: String(b.plate || '').slice(0, 20),
            model: String(b.model || '').slice(0, 120),
            color: String(b.color || '').slice(0, 60),
            year: String(b.year || '').slice(0, 20),
            currentKm: Number(b.currentKm) || 0,
            driverName: String(b.driverName || '').slice(0, 150),
            sector: String(b.sector || '').slice(0, 120),
            fuelInitial: Number(b.fuelInitial) || 0,
            fuelFinal: Number(b.fuelFinal) || 0,
            refueled: Boolean(b.refueled),
            refueledLiters: Number(b.refueledLiters) || 0,
            tiresJson: JSON.stringify(b.tires && typeof b.tires === 'object' ? b.tires : {}),
            checklistJson: JSON.stringify(
              b.checklist && typeof b.checklist === 'object' ? b.checklist : {}
            ),
            vehiclePhotosJson: JSON.stringify(
              b.vehiclePhotos && typeof b.vehiclePhotos === 'object' ? b.vehiclePhotos : {}
            ),
            observations: String(b.observations || ''),
            fleetManagerSignature: String(b.fleetManagerSignature || ''),
            fleetReleased:
              b.fleetReleased === 'liberado' || b.fleetReleased === 'nao_liberado'
                ? b.fleetReleased
                : 'pendente',
            notReleasedReason: String(b.notReleasedReason || ''),
            residenceAddress: String(b.residenceAddress || ''),
            residenceDepartureTime: String(b.residenceDepartureTime || ''),
            residenceDepartureKm: Number(b.residenceDepartureKm) || 0,
            companyArrivalTime: String(b.companyArrivalTime || ''),
            companyArrivalKm: Number(b.companyArrivalKm) || 0,
            team: String(b.team || ''),
            driverSignature: String(b.driverSignature || ''),
            additionalObservations: String(b.additionalObservations || ''),
            createdByName: String(b.createdByName || b.driverName || ''),
            createdByEmail: String(b.createdByEmail || ''),
            updatedByName: String(b.updatedByName || ''),
            updatedByEmail: String(b.updatedByEmail || ''),
            updatedByRole: String(b.updatedByRole || ''),
            createdAt: typeof b.createdAt === 'string' && b.createdAt ? b.createdAt : now,
            updatedAt: typeof b.updatedAt === 'string' && b.updatedAt ? b.updatedAt : now,
          });
          insertedBulletinIds.add(String(b.id).slice(0, 120));
          bulletinsAdded += 1;
        }

        for (const t of input.trips) {
          const tripId = String(t?.id || '').slice(0, 120);
          const bulletinId = String(t?.bulletinId || '').slice(0, 120);
          if (!tripId || !bulletinId || !insertedBulletinIds.has(bulletinId)) continue;

          await tx.insert(trips).values({
            id: tripId,
            bulletinId,
            orderIndex: Number(t.orderIndex) || 1,
            destination: String((t as any).client || t.destination || 'Cliente não informado').slice(0, 300),
            serviceOrderNumber: String((t as any).location ?? t.serviceOrderNumber ?? '').slice(0, 120),
            mechanic: String(t.mechanic || '').slice(0, 150),
            departureTime: String(t.departureTime || '').slice(0, 20),
            departureKm: Number(t.departureKm) || 0,
            arrivalTime: String(t.arrivalTime || '').slice(0, 20),
            arrivalKm: Number(t.arrivalKm) || 0,
            serviceExecuted: String(t.serviceExecuted || '').slice(0, 400),
            nextDepartureTime: String(t.nextDepartureTime || '').slice(0, 20),
            roadConditionSummary: String(t.roadConditionSummary || '').slice(0, 500),
            roadConditionSeverity:
              t.roadConditionSeverity === 'livre' ||
              t.roadConditionSeverity === 'moderado' ||
              t.roadConditionSeverity === 'critico'
                ? t.roadConditionSeverity
                : 'desconhecido',
            createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : now,
            updatedAt: typeof t.updatedAt === 'string' && t.updatedAt ? t.updatedAt : now,
          });
          tripsAdded += 1;
        }

        for (const log of input.auditLogs) {
          if (!log || !log.action) continue;
          await tx.insert(auditLogs).values({
            entityType: String(log.entityType || 'bulletin'),
            entityId: String(log.entityId || ''),
            bulletinId: String(log.bulletinId || ''),
            action: String(log.action || 'restore'),
            actorUserId: Number(log.actorUserId) || actor.id,
            actorName: String(log.actorName || ''),
            actorEmail: String(log.actorEmail || ''),
            actorRole: String(log.actorRole || 'motorista'),
            details: String(log.details || ''),
            createdAt: typeof log.createdAt === 'string' && log.createdAt ? log.createdAt : now,
          });
          auditLogsAdded += 1;
        }
      } else {
        // MERGE MODE: Merge by record id (and email/uid for users).
        // Conflict resolution rule: newer record (updatedAt / createdAt) wins; missing existing records are preserved.
        const existingUsers = await tx.select().from(users);
        const existingByUid = new Map(existingUsers.map((u) => [u.uid, u]));
        const existingByEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u]));

        for (const u of input.users) {
          const normalizedEmail = String(u.email || '').trim().toLowerCase();
          const normalizedUid = String(u.uid || '').trim();
          if (!normalizedEmail || !normalizedUid) continue;

          const existingUser =
            existingByUid.get(normalizedUid) ?? existingByEmail.get(normalizedEmail);

          if (!existingUser) {
            const passwordHash = `reset-required:${randomBytes(32).toString('hex')}`;
            const inserted = await tx
              .insert(users)
              .values({
                uid: normalizedUid,
                name: String(u.name || normalizedEmail).slice(0, 120),
                email: normalizedEmail,
                passwordHash,
                role: normalizeUserRole(u.role),
                active: u.active !== false,
                recoveryEmail: backupUserRecoveryEmail(u) ?? '',
                mustChangePassword: backupUserMustChangePassword(u),
                createdAt: u.createdAt ? new Date(u.createdAt) : new Date(),
              })
              .returning();
            const createdRow = inserted[0];
            existingByUid.set(createdRow.uid, createdRow);
            existingByEmail.set(createdRow.email.toLowerCase(), createdRow);
            if (typeof u.id === 'number') userIdMap.set(u.id, createdRow.id);
            userUidMap.set(createdRow.uid, createdRow.id);
            userEmailMap.set(createdRow.email.toLowerCase(), createdRow.id);
            usersAdded += 1;
          } else {
            if (typeof u.id === 'number') userIdMap.set(u.id, existingUser.id);
            userUidMap.set(normalizedUid, existingUser.id);
            userEmailMap.set(normalizedEmail, existingUser.id);

            const incomingTs = parseIsoTimestampMs(u.createdAt);
            const existingTs = existingUser.createdAt ? existingUser.createdAt.getTime() : 0;
            const isSelf = existingUser.id === actor.id;

            const incomingRecoveryEmail = backupUserRecoveryEmail(u);
            const profileChanged = Boolean(u.name && u.name !== existingUser.name);
            const recoveryChanged =
              incomingRecoveryEmail !== undefined &&
              incomingRecoveryEmail !== (existingUser.recoveryEmail || '');
            const mustChangeChanged =
              typeof u.mustChangePassword === 'boolean' &&
              u.mustChangePassword !== Boolean(existingUser.mustChangePassword);
            if (
              !isSelf &&
              incomingTs >= existingTs &&
              (profileChanged || recoveryChanged || mustChangeChanged)
            ) {
              await tx
                .update(users)
                .set({
                  ...(profileChanged
                    ? {
                        name: String(u.name).slice(0, 120),
                        role: normalizeUserRole(u.role),
                        active: u.active !== false,
                      }
                    : {}),
                  ...(recoveryChanged ? { recoveryEmail: incomingRecoveryEmail } : {}),
                  ...(mustChangeChanged
                    ? { mustChangePassword: u.mustChangePassword as boolean }
                    : {}),
                })
                .where(eq(users.id, existingUser.id));
              usersUpdated += 1;
            }
          }
        }

        const existingBulletins = await tx.select().from(bulletins);
        const existingBulletinMap = new Map(existingBulletins.map((b) => [b.id, b]));
        const validBulletinIds = new Set(existingBulletins.map((b) => b.id));

        for (const b of input.bulletins) {
          const bId = String(b?.id || '').slice(0, 120);
          if (!bId) continue;

          const resolvedUserId =
            (typeof b.userId === 'number' ? userIdMap.get(b.userId) : undefined) ??
            (b.ownerUid ? userUidMap.get(b.ownerUid) : undefined) ??
            (b.ownerId ? userUidMap.get(b.ownerId) : undefined) ??
            (b.createdByEmail ? userEmailMap.get(b.createdByEmail.toLowerCase()) : undefined) ??
            actor.id;

          const existing = existingBulletinMap.get(bId);
          const payloadValues = {
            userId: resolvedUserId,
            bulletinNumber: String(b.bulletinNumber || `BDT-${Date.now()}`).slice(0, 80),
            date: String(b.date || now.slice(0, 10)).slice(0, 20),
            status: b.status === 'finalizado' ? 'finalizado' : 'rascunho',
            plate: String(b.plate || '').slice(0, 20),
            model: String(b.model || '').slice(0, 120),
            color: String(b.color || '').slice(0, 60),
            year: String(b.year || '').slice(0, 20),
            currentKm: Number(b.currentKm) || 0,
            driverName: String(b.driverName || '').slice(0, 150),
            sector: String(b.sector || '').slice(0, 120),
            fuelInitial: Number(b.fuelInitial) || 0,
            fuelFinal: Number(b.fuelFinal) || 0,
            refueled: Boolean(b.refueled),
            refueledLiters: Number(b.refueledLiters) || 0,
            tiresJson: JSON.stringify(b.tires && typeof b.tires === 'object' ? b.tires : {}),
            checklistJson: JSON.stringify(
              b.checklist && typeof b.checklist === 'object' ? b.checklist : {}
            ),
            vehiclePhotosJson: JSON.stringify(
              b.vehiclePhotos && typeof b.vehiclePhotos === 'object' ? b.vehiclePhotos : {}
            ),
            observations: String(b.observations || ''),
            fleetManagerSignature: String(b.fleetManagerSignature || ''),
            fleetReleased:
              b.fleetReleased === 'liberado' || b.fleetReleased === 'nao_liberado'
                ? b.fleetReleased
                : 'pendente',
            notReleasedReason: String(b.notReleasedReason || ''),
            residenceAddress: String(b.residenceAddress || ''),
            residenceDepartureTime: String(b.residenceDepartureTime || ''),
            residenceDepartureKm: Number(b.residenceDepartureKm) || 0,
            companyArrivalTime: String(b.companyArrivalTime || ''),
            companyArrivalKm: Number(b.companyArrivalKm) || 0,
            team: String(b.team || ''),
            driverSignature: String(b.driverSignature || ''),
            additionalObservations: String(b.additionalObservations || ''),
            createdByName: String(b.createdByName || b.driverName || ''),
            createdByEmail: String(b.createdByEmail || ''),
            updatedByName: String(b.updatedByName || ''),
            updatedByEmail: String(b.updatedByEmail || ''),
            updatedByRole: String(b.updatedByRole || ''),
            createdAt: typeof b.createdAt === 'string' && b.createdAt ? b.createdAt : now,
            updatedAt: typeof b.updatedAt === 'string' && b.updatedAt ? b.updatedAt : now,
          };

          if (!existing) {
            await tx.insert(bulletins).values({ id: bId, ...payloadValues });
            validBulletinIds.add(bId);
            bulletinsAdded += 1;
          } else {
            const incomingTs = parseIsoTimestampMs(b.updatedAt, b.createdAt);
            const existingTs = parseIsoTimestampMs(existing.updatedAt, existing.createdAt);
            if (incomingTs >= existingTs) {
              await tx.update(bulletins).set(payloadValues).where(eq(bulletins.id, bId));
              bulletinsUpdated += 1;
            } else {
              bulletinsSkippedOlder += 1;
            }
          }
        }

        const existingTrips = await tx.select().from(trips);
        const existingTripMap = new Map(existingTrips.map((t) => [t.id, t]));

        for (const t of input.trips) {
          const tripId = String(t?.id || '').slice(0, 120);
          const bulletinId = String(t?.bulletinId || '').slice(0, 120);
          if (!tripId || !bulletinId || !validBulletinIds.has(bulletinId)) continue;

          const existing = existingTripMap.get(tripId);
          const tripValues = {
            bulletinId,
            orderIndex: Number(t.orderIndex) || 1,
            destination: String((t as any).client || t.destination || 'Cliente não informado').slice(0, 300),
            serviceOrderNumber: String((t as any).location ?? t.serviceOrderNumber ?? '').slice(0, 120),
            mechanic: String(t.mechanic || '').slice(0, 150),
            departureTime: String(t.departureTime || '').slice(0, 20),
            departureKm: Number(t.departureKm) || 0,
            arrivalTime: String(t.arrivalTime || '').slice(0, 20),
            arrivalKm: Number(t.arrivalKm) || 0,
            serviceExecuted: String(t.serviceExecuted || '').slice(0, 400),
            nextDepartureTime: String(t.nextDepartureTime || '').slice(0, 20),
            roadConditionSummary: String(t.roadConditionSummary || '').slice(0, 500),
            roadConditionSeverity:
              t.roadConditionSeverity === 'livre' ||
              t.roadConditionSeverity === 'moderado' ||
              t.roadConditionSeverity === 'critico'
                ? t.roadConditionSeverity
                : 'desconhecido',
            createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : now,
            updatedAt: typeof t.updatedAt === 'string' && t.updatedAt ? t.updatedAt : now,
          };

          if (!existing) {
            await tx.insert(trips).values({ id: tripId, ...tripValues });
            tripsAdded += 1;
          } else {
            const incomingTs = parseIsoTimestampMs(t.updatedAt, t.createdAt);
            const existingTs = parseIsoTimestampMs(existing.updatedAt, existing.createdAt);
            if (incomingTs >= existingTs) {
              await tx.update(trips).set(tripValues).where(eq(trips.id, tripId));
              tripsUpdated += 1;
            } else {
              tripsSkippedOlder += 1;
            }
          }
        }

        const existingLogs = await tx.select().from(auditLogs);
        const existingLogKeys = new Set(
          existingLogs.map(
            (l) => `${l.entityType}|${l.entityId}|${l.action}|${l.actorEmail}|${l.createdAt}`
          )
        );

        for (const log of input.auditLogs) {
          if (!log || !log.action) continue;
          const sig = `${log.entityType || 'bulletin'}|${log.entityId || ''}|${log.action}|${
            log.actorEmail || ''
          }|${log.createdAt || ''}`;
          if (existingLogKeys.has(sig)) continue;
          existingLogKeys.add(sig);

          await tx.insert(auditLogs).values({
            entityType: String(log.entityType || 'bulletin'),
            entityId: String(log.entityId || ''),
            bulletinId: String(log.bulletinId || ''),
            action: String(log.action || 'restore'),
            actorUserId: Number(log.actorUserId) || actor.id,
            actorName: String(log.actorName || ''),
            actorEmail: String(log.actorEmail || ''),
            actorRole: String(log.actorRole || 'motorista'),
            details: String(log.details || ''),
            createdAt: typeof log.createdAt === 'string' && log.createdAt ? log.createdAt : now,
          });
          auditLogsAdded += 1;
        }
      }

      // Synchronize PostgreSQL sequences after restore/merge
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), true)`
      );
      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('audit_logs', 'id'), COALESCE((SELECT MAX(id) FROM audit_logs), 1), true)`
      );

      await writeAuditLog(tx, {
        entityType: 'backup',
        entityId: `restore_${Date.now()}`,
        bulletinId: '',
        action: input.source === 'cloud' ? 'restore_backup' : 'import_backup',
        actor,
        details: `${
          input.source === 'cloud' ? 'Restauração da nuvem' : 'Importação de arquivo'
        } (${input.mode === 'replace' ? 'Substituir tudo' : 'Mesclar'}): +${bulletinsAdded} BDTs inseridos, ${bulletinsUpdated} atualizados, +${tripsAdded} deslocamentos.`,
        createdAt: now,
      });

      const modeLabel = input.mode === 'replace' ? 'Substituição completa' : 'Mesclagem por ID';
      return {
        mode: input.mode,
        appliedCounts: {
          usersAdded,
          usersUpdated,
          bulletinsAdded,
          bulletinsUpdated,
          bulletinsSkippedOlder,
          tripsAdded,
          tripsUpdated,
          tripsSkippedOlder,
          auditLogsAdded,
          settingsApplied: Boolean(input.settingsApplied),
        },
        message: `${modeLabel} concluída: ${bulletinsAdded} boletim(ns) adicionado(s), ${bulletinsUpdated} atualizado(s), ${tripsAdded} deslocamento(s) restaurado(s).`,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database import backup snapshot failed:', error);
    throw new Error('Erro ao restaurar os dados do backup no banco de dados.', {
      cause: error,
    });
  }
}

// ---------------------------------------------------------------------------
// Backup automático do servidor (tabela system_backups, payload criptografado)
// ---------------------------------------------------------------------------
//
// A tabela vive em public.system_backups quando há permissão de CREATE no
// schema public. Em produção (Postgres 18, public pertencente a
// pg_database_owner) nem o usuário de runtime nem o administrativo têm esse
// CREATE (42501), então o fallback cria um schema próprio, bdt_backups, e a
// tabela como bdt_backups.system_backups. Qual das duas existe é descoberto
// uma vez (to_regclass) e cacheado; todas as operações usam SQL cru
// parametrizado com o nome qualificado vindo desta lista fechada — nunca de
// entrada do usuário.

const SYSTEM_BACKUP_TABLES = ['public.system_backups', 'bdt_backups.system_backups'] as const;
type SystemBackupTable = (typeof SYSTEM_BACKUP_TABLES)[number];

let systemBackupSchemaPromise: Promise<boolean> | null = null;
let resolvedSystemBackupTable: SystemBackupTable | null = null;

function systemBackupTableDdl(table: SystemBackupTable): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${table} (
      id serial PRIMARY KEY,
      created_at text NOT NULL,
      size_bytes integer NOT NULL DEFAULT 0,
      checksum text NOT NULL DEFAULT '',
      payload text NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_system_backups_created ON ${table} (created_at)`,
  ];
}

async function grantSystemBackupAccess(table: SystemBackupTable): Promise<void> {
  if (table === 'bdt_backups.system_backups') {
    await grantRuntimeAccess(
      ['bdt_backups.system_backups'],
      ['bdt_backups.system_backups_id_seq'],
      ['bdt_backups']
    );
  } else {
    await grantRuntimeAccess(['public.system_backups'], ['public.system_backups_id_seq']);
  }
}

/** Qual tabela de backups já existe (public tem preferência), ou null. */
async function discoverSystemBackupTable(): Promise<SystemBackupTable | null> {
  const rows = await queryRuntime<{ public_table: string | null; fallback_table: string | null }>(
    `SELECT to_regclass('public.system_backups')::text AS public_table,
            to_regclass('bdt_backups.system_backups')::text AS fallback_table`
  );
  if (rows[0]?.public_table) return 'public.system_backups';
  if (rows[0]?.fallback_table) return 'bdt_backups.system_backups';
  return null;
}

/**
 * Fallback: cria o schema próprio bdt_backups e a tabela dentro dele.
 * Tenta pela conexão administrativa (ou runtime, sem credenciais admin);
 * se ela não tiver CREATE no banco (42501) e houver admin, tenta também
 * pela conexão de runtime — quem conseguir criar vira owner do schema.
 */
async function createFallbackSystemBackupTable(): Promise<void> {
  const statements = [
    `CREATE SCHEMA IF NOT EXISTS bdt_backups`,
    ...systemBackupTableDdl('bdt_backups.system_backups'),
  ];
  try {
    await executeDdl(statements);
  } catch (error) {
    if (pgErrorCode(error) !== '42501' || !hasAdminDbCredentials()) throw error;
    await executeDdl(statements, { connection: 'runtime' });
  }
  await grantSystemBackupAccess('bdt_backups.system_backups');
}

/**
 * Garante a tabela system_backups de forma idempotente (projeto sem
 * migrations). Ordem: se alguma das tabelas já existe, usa essa; senão tenta
 * public.system_backups pelo DDL administrativo e, em 42501, cai para o
 * schema próprio bdt_backups. Nunca lança: em falha loga erro claro e
 * retorna false.
 */
export function ensureSystemBackupSchema(): Promise<boolean> {
  if (!systemBackupSchemaPromise) {
    systemBackupSchemaPromise = (async () => {
      try {
        const existing = await discoverSystemBackupTable().catch(() => null);
        if (existing) {
          resolvedSystemBackupTable = existing;
          // Índice e GRANTs best-effort: a tabela já existe e pode ser de
          // outro owner; sem eles o backup continua funcionando.
          await executeDdl([
            `CREATE INDEX IF NOT EXISTS idx_system_backups_created ON ${existing} (created_at)`,
          ]).catch(() => undefined);
          await grantSystemBackupAccess(existing);
          return true;
        }
        try {
          await executeDdl(systemBackupTableDdl('public.system_backups'));
          resolvedSystemBackupTable = 'public.system_backups';
          await grantSystemBackupAccess('public.system_backups');
          return true;
        } catch (error) {
          if (pgErrorCode(error) !== '42501') throw error;
          // A tabela pública pode ter sido criada e só o índice ter falhado;
          // nesse caso ela é a tabela válida, sem fallback.
          const afterFailure = await discoverSystemBackupTable().catch(() => null);
          if (afterFailure) {
            resolvedSystemBackupTable = afterFailure;
            await grantSystemBackupAccess(afterFailure);
            return true;
          }
          await createFallbackSystemBackupTable();
          resolvedSystemBackupTable = 'bdt_backups.system_backups';
          console.log(
            'Sem permissão de CREATE no schema public (42501); ' +
              'backups do servidor usarão bdt_backups.system_backups.'
          );
          return true;
        }
      } catch (error) {
        console.error(
          'Falha ao garantir a tabela system_backups. O servidor continua no ar, ' +
            'mas o backup automático do servidor ficará indisponível até isso ser corrigido:',
          error
        );
        systemBackupSchemaPromise = null;
        return false;
      }
    })();
  }
  return systemBackupSchemaPromise;
}

/**
 * Nome qualificado da tabela de backups, da lista fechada acima. Garante o
 * schema antes; lança se a tabela estiver indisponível.
 */
async function resolveSystemBackupTable(): Promise<SystemBackupTable> {
  if (resolvedSystemBackupTable) return resolvedSystemBackupTable;
  await ensureSystemBackupSchema();
  if (resolvedSystemBackupTable) return resolvedSystemBackupTable;
  const discovered = await discoverSystemBackupTable().catch(() => null);
  if (discovered) {
    resolvedSystemBackupTable = discovered;
    return discovered;
  }
  throw new Error('Tabela system_backups indisponível (ver log de schema).');
}

interface ServerBackupDbRow extends Record<string, unknown> {
  id: number;
  created_at: string;
  size_bytes: number;
  checksum: string;
  payload?: string;
}

function toServerBackupRecord(row: ServerBackupDbRow): ServerBackupRecord {
  return {
    id: row.id,
    createdAt: row.created_at,
    sizeBytes: row.size_bytes,
    checksum: row.checksum,
  };
}

export async function listServerBackups(limit = 14): Promise<ServerBackupRecord[]> {
  const table = await resolveSystemBackupTable();
  const rows = await queryRuntime<ServerBackupDbRow>(
    `SELECT id, created_at, size_bytes, checksum FROM ${table}
      ORDER BY id DESC LIMIT $1`,
    [Math.max(1, Math.min(100, limit))]
  );
  return rows.map(toServerBackupRecord);
}

export async function getLatestServerBackup(): Promise<ServerBackupRecord | null> {
  const rows = await listServerBackups(1);
  return rows[0] ?? null;
}

export async function getServerBackupPayload(
  id: number
): Promise<{ record: ServerBackupRecord; payload: string } | null> {
  const table = await resolveSystemBackupTable();
  const rows = await queryRuntime<ServerBackupDbRow>(
    `SELECT id, created_at, size_bytes, checksum, payload FROM ${table}
      WHERE id = $1 LIMIT 1`,
    [id]
  );
  if (!rows[0]) return null;
  return { record: toServerBackupRecord(rows[0]), payload: rows[0].payload ?? '' };
}

/** Insere um backup do servidor e aplica a retenção (últimos `keep`). */
export async function insertServerBackup(
  input: { createdAt: string; sizeBytes: number; checksum: string; payload: string },
  keep = 14
): Promise<ServerBackupRecord> {
  const table = await resolveSystemBackupTable();
  return withRuntimeTransaction(async (query) => {
    const inserted = await query<ServerBackupDbRow>(
      `INSERT INTO ${table} (created_at, size_bytes, checksum, payload)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at, size_bytes, checksum`,
      [input.createdAt, input.sizeBytes, input.checksum, input.payload]
    );
    const keepRows = await query<{ id: number }>(
      `SELECT id FROM ${table} ORDER BY id DESC LIMIT $1`,
      [Math.max(1, keep)]
    );
    const keepIds = keepRows.map((row) => row.id);
    if (keepIds.length > 0) {
      await query(`DELETE FROM ${table} WHERE id <> ALL($1::int[])`, [keepIds]);
    }
    return toServerBackupRecord(inserted[0]);
  });
}

// ---------------------------------------------------------------------------
// Estado persistente do alerta de falha do backup do servidor
// ---------------------------------------------------------------------------
//
// O limite de 1 e-mail de alerta por dia precisa sobreviver a republicações e
// valer entre instâncias, então o instante do último alerta enviado fica numa
// tabela de uma linha só (id = 1), no MESMO schema resolvido da tabela de
// backups (public ou bdt_backups, lista fechada abaixo). A criação segue o
// mesmo ensure idempotente/fallback do system_backups. Se a tabela de estado
// estiver indisponível, as funções lançam e quem chama cai para o limite em
// memória — o alerta nunca é bloqueado por falha do estado.

const BACKUP_ALERT_STATE_TABLES = {
  'public.system_backups': 'public.backup_alert_state',
  'bdt_backups.system_backups': 'bdt_backups.backup_alert_state',
} as const;
type BackupAlertStateTable =
  (typeof BACKUP_ALERT_STATE_TABLES)[keyof typeof BACKUP_ALERT_STATE_TABLES];

let backupAlertStateSchemaPromise: Promise<boolean> | null = null;
let resolvedBackupAlertStateTable: BackupAlertStateTable | null = null;

function backupAlertStateTableDdl(table: BackupAlertStateTable): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${table} (
      id integer PRIMARY KEY CHECK (id = 1),
      last_alert_at text NOT NULL DEFAULT ''
    )`,
  ];
}

async function grantBackupAlertStateAccess(table: BackupAlertStateTable): Promise<void> {
  if (table === 'bdt_backups.backup_alert_state') {
    await grantRuntimeAccess(['bdt_backups.backup_alert_state'], [], ['bdt_backups']);
  } else {
    await grantRuntimeAccess(['public.backup_alert_state'], []);
  }
}

/**
 * Garante a tabela de estado do alerta no schema resolvido dos backups.
 * Nunca lança: em falha loga e retorna false (nova tentativa na próxima
 * chamada).
 */
export function ensureBackupAlertStateSchema(): Promise<boolean> {
  if (!backupAlertStateSchemaPromise) {
    backupAlertStateSchemaPromise = (async () => {
      try {
        const backupTable = await resolveSystemBackupTable();
        const table = BACKUP_ALERT_STATE_TABLES[backupTable];
        try {
          await executeDdl(backupAlertStateTableDdl(table));
        } catch (error) {
          // Mesmo fallback da criação do schema próprio: se a conexão
          // administrativa não tiver CREATE (42501), tenta a de runtime,
          // que pode ser a owner do schema bdt_backups.
          if (pgErrorCode(error) !== '42501' || !hasAdminDbCredentials()) throw error;
          await executeDdl(backupAlertStateTableDdl(table), { connection: 'runtime' });
        }
        resolvedBackupAlertStateTable = table;
        await grantBackupAlertStateAccess(table);
        return true;
      } catch (error) {
        console.error(
          'Falha ao garantir a tabela backup_alert_state. O limite de alertas ' +
            'de backup usará apenas a memória desta instância até isso ser corrigido:',
          error instanceof Error ? error.message : error
        );
        backupAlertStateSchemaPromise = null;
        return false;
      }
    })();
  }
  return backupAlertStateSchemaPromise;
}

async function resolveBackupAlertStateTable(): Promise<BackupAlertStateTable> {
  if (resolvedBackupAlertStateTable) return resolvedBackupAlertStateTable;
  const ok = await ensureBackupAlertStateSchema();
  if (ok && resolvedBackupAlertStateTable) return resolvedBackupAlertStateTable;
  throw new Error('Tabela backup_alert_state indisponível (ver log de schema).');
}

/**
 * Instante (ISO) do último e-mail de alerta de backup enviado, ou null se
 * nenhum foi registrado. Lança se a tabela de estado estiver indisponível —
 * quem chama decide o fallback (limite em memória).
 */
export async function getLastServerBackupAlertAt(): Promise<string | null> {
  const table = await resolveBackupAlertStateTable();
  const rows = await queryRuntime<{ last_alert_at: string }>(
    `SELECT last_alert_at FROM ${table} WHERE id = 1 LIMIT 1`
  );
  const value = rows[0]?.last_alert_at?.trim();
  return value ? value : null;
}

/** Registra o envio de um alerta de backup (upsert da linha única). */
export async function recordServerBackupAlertSent(sentAtIso: string): Promise<void> {
  const table = await resolveBackupAlertStateTable();
  await queryRuntime(
    `INSERT INTO ${table} (id, last_alert_at) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET last_alert_at = EXCLUDED.last_alert_at`,
    [sentAtIso]
  );
}
