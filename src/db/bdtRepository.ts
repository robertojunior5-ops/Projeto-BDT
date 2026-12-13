import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import type { AccountUser, UserRole } from '../types.ts';
import { db } from './index.ts';
import {
  bulletins,
  trips,
  users,
  type BulletinRow,
  type TripRow,
  type UserRow,
} from './schema.ts';

export class DomainError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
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
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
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
        assignedRole = (countRows[0]?.count ?? 0) === 0 ? 'admin' : 'motorista';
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
          driverName: payload.driverName,
          sector: payload.sector,
          fuelInitial: payload.fuelInitial,
          fuelFinal: payload.fuelFinal,
          refueled: payload.refueled,
          refueledLiters: payload.refueledLiters,
          tiresJson: payload.tiresJson,
          checklistJson: payload.checklistJson,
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
    const condition = isFleetSupervisor(user)
      ? eq(bulletins.id, bulletinId)
      : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

    const existingRows = await db.select().from(bulletins).where(condition).limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Boletim não encontrado ou sem permissão de edição.');
    }
    if (existing.status === 'finalizado') {
      throw new DomainError(409, 'Boletins finalizados são bloqueados e não podem ser editados.');
    }

    const canApproveFleet = isFleetSupervisor(user);

    const updated = await db
      .update(bulletins)
      .set({
        bulletinNumber: payload.bulletinNumber || existing.bulletinNumber,
        date: payload.date || existing.date,
        status: 'rascunho',
        plate: payload.plate,
        model: payload.model,
        color: payload.color,
        year: payload.year,
        currentKm: payload.currentKm,
        driverName: payload.driverName,
        sector: payload.sector,
        fuelInitial: payload.fuelInitial,
        fuelFinal: payload.fuelFinal,
        refueled: payload.refueled,
        refueledLiters: payload.refueledLiters,
        tiresJson: payload.tiresJson,
        checklistJson: payload.checklistJson,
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
        updatedAt: new Date().toISOString(),
      })
      .where(eq(bulletins.id, bulletinId))
      .returning();

    return rowToBulletin(updated[0]);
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
    const condition = isFleetSupervisor(user)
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

    const canApproveFleet = isFleetSupervisor(user);

    const updated = await db
      .update(bulletins)
      .set({
        bulletinNumber: payload.bulletinNumber || existing.bulletinNumber,
        date: payload.date || existing.date,
        status: 'finalizado',
        plate: payload.plate ?? existing.plate,
        model: payload.model ?? existing.model,
        color: payload.color ?? existing.color,
        year: payload.year ?? existing.year,
        currentKm: payload.currentKm ?? existing.currentKm,
        driverName: payload.driverName ?? existing.driverName,
        sector: payload.sector ?? existing.sector,
        fuelInitial: payload.fuelInitial ?? existing.fuelInitial,
        fuelFinal: payload.fuelFinal ?? existing.fuelFinal,
        refueled: payload.refueled ?? existing.refueled,
        refueledLiters: payload.refueledLiters ?? existing.refueledLiters,
        tiresJson: payload.tiresJson ?? existing.tiresJson,
        checklistJson: payload.checklistJson ?? existing.checklistJson,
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
        updatedAt: new Date().toISOString(),
      })
      .where(eq(bulletins.id, bulletinId))
      .returning();

    return rowToBulletin(updated[0]);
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
      .select({ id: bulletins.id, status: bulletins.status })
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

    await db.delete(bulletins).where(eq(bulletins.id, bulletinId));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database delete bulletin failed:', error);
    throw new Error('Erro ao excluir boletim do banco de dados.', { cause: error });
  }
}

async function assertEditableBulletinAccess(user: UserRow, bulletinId: string) {
  const condition = isFleetSupervisor(user)
    ? eq(bulletins.id, bulletinId)
    : and(eq(bulletins.id, bulletinId), eq(bulletins.userId, user.id));

  const parentRows = await db
    .select({ id: bulletins.id, status: bulletins.status })
    .from(bulletins)
    .where(condition)
    .limit(1);

  const parent = parentRows[0];
  if (!parent) {
    throw new DomainError(404, 'Boletim não encontrado ou sem permissão.');
  }
  if (parent.status === 'finalizado') {
    throw new DomainError(409, 'Boletim finalizado não permite alterar deslocamentos.');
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
    await assertEditableBulletinAccess(user, bulletinId);

    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(trips)
      .where(eq(trips.bulletinId, bulletinId));
    const nextOrder = payload.orderIndex || (countRows[0]?.count ?? 0) + 1;

    const now = new Date().toISOString();
    const inserted = await db
      .insert(trips)
      .values({
        id: generateId('trip'),
        bulletinId,
        orderIndex: nextOrder,
        destination: payload.destination,
        serviceOrderNumber: payload.serviceOrderNumber,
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

    return rowToTrip(inserted[0]);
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
    await assertEditableBulletinAccess(user, bulletinId);

    const existingRows = await db
      .select()
      .from(trips)
      .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new DomainError(404, 'Deslocamento não encontrado.');
    }

    const updated = await db
      .update(trips)
      .set({
        orderIndex: payload.orderIndex ?? existing.orderIndex,
        destination: payload.destination ?? existing.destination,
        serviceOrderNumber: payload.serviceOrderNumber ?? existing.serviceOrderNumber,
        departureTime: payload.departureTime ?? existing.departureTime,
        departureKm: payload.departureKm ?? existing.departureKm,
        arrivalTime: payload.arrivalTime ?? existing.arrivalTime,
        arrivalKm: payload.arrivalKm ?? existing.arrivalKm,
        serviceExecuted: payload.serviceExecuted ?? existing.serviceExecuted,
        nextDepartureTime: payload.nextDepartureTime ?? existing.nextDepartureTime,
        roadConditionSummary: payload.roadConditionSummary ?? existing.roadConditionSummary,
        roadConditionSeverity: payload.roadConditionSeverity ?? existing.roadConditionSeverity,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)))
      .returning();

    return rowToTrip(updated[0]);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database update trip failed:', error);
    throw new Error('Erro ao atualizar deslocamento no banco de dados.', { cause: error });
  }
}

export async function deleteTripForUser(user: UserRow, bulletinId: string, tripId: string) {
  try {
    await assertEditableBulletinAccess(user, bulletinId);
    await db
      .delete(trips)
      .where(and(eq(trips.id, tripId), eq(trips.bulletinId, bulletinId)));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database delete trip failed:', error);
    throw new Error('Erro ao excluir deslocamento do banco de dados.', { cause: error });
  }
}
