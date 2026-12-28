import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  BACKUP_APP_NAME,
  BACKUP_FORMAT_VERSION,
  type BackupCollectionCounts,
  type BackupPlainFileEnvelope,
  type CloudBackupRecord,
  type CloudBackupType,
} from '../types';
import type { AuthUser } from './authClient';
import {
  assertAdminBackupAccess,
  createFullBackupEnvelope,
  recordBackupAudit,
  validatePlainBackupEnvelope,
} from './backupService';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';

const BACKUPS_COLLECTION = 'backups';
const CHUNK_CHAR_LIMIT = 500_000;
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DAILY_RETENTION_COUNT = 7;
const WEEKLY_RETENTION_COUNT = 4;

export interface FirebaseAdminSession {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

function toSession(fbUser: FirebaseUser | null): FirebaseAdminSession | null {
  if (!fbUser) return null;
  return {
    uid: fbUser.uid,
    email: fbUser.email || '',
    displayName: fbUser.displayName || fbUser.email || 'Administrador',
    emailVerified: fbUser.emailVerified,
  };
}

export function subscribeFirebaseAdminAuth(
  callback: (session: FirebaseAdminSession | null) => void
): () => void {
  return onAuthStateChanged(auth, (fbUser) => {
    callback(toSession(fbUser));
  });
}

export async function connectFirebaseGoogleAdmin(
  appUser: AuthUser | null | undefined
): Promise<FirebaseAdminSession> {
  assertAdminBackupAccess(appUser);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  const session = toSession(cred.user);
  if (!session) {
    throw new Error('Não foi possível obter os dados da conta Google autenticada.');
  }
  return session;
}

export async function disconnectFirebaseAdmin(): Promise<void> {
  await signOut(auth);
}

function splitIntoChunks(serialized: string): string[] {
  if (serialized.length === 0) return ['{}'];
  const chunks: string[] = [];
  for (let i = 0; i < serialized.length; i += CHUNK_CHAR_LIMIT) {
    chunks.push(serialized.slice(i, i + CHUNK_CHAR_LIMIT));
  }
  return chunks;
}

function getSaoPauloDayKey(ms: number): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(ms));
    const y = parts.find((p) => p.type === 'year')?.value || '1970';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function getIsoWeekKey(dayKey: string): string {
  const [yStr, mStr, dStr] = dayKey.split('-');
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeAutomaticRetentionKeepSet(records: CloudBackupRecord[]): Set<string> {
  const automaticOnly = records
    .filter((r) => r.type === 'automatic')
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const keepIds = new Set<string>();
  const keptDays = new Set<string>();
  const keptWeeks = new Set<string>();

  for (const rec of automaticOnly) {
    const dayKey = getSaoPauloDayKey(rec.createdAtMs);
    if (!keptDays.has(dayKey) && keptDays.size < DAILY_RETENTION_COUNT) {
      keptDays.add(dayKey);
      keepIds.add(rec.id);
    }
  }

  for (const rec of automaticOnly) {
    const dayKey = getSaoPauloDayKey(rec.createdAtMs);
    const weekKey = getIsoWeekKey(dayKey);
    if (!keptWeeks.has(weekKey) && keptWeeks.size < WEEKLY_RETENTION_COUNT) {
      keptWeeks.add(weekKey);
      keepIds.add(rec.id);
    }
  }

  return keepIds;
}

function docToCloudBackupRecord(id: string, raw: Record<string, any>): CloudBackupRecord {
  const counts: BackupCollectionCounts = {
    users: Number(raw?.counts?.users) || 0,
    bulletins: Number(raw?.counts?.bulletins) || 0,
    trips: Number(raw?.counts?.trips) || 0,
    vehicles: Number(raw?.counts?.vehicles) || 0,
    auditLogs: Number(raw?.counts?.auditLogs) || 0,
    settings: Number(raw?.counts?.settings) || 0,
  };
  return {
    id,
    appName: String(raw?.appName || BACKUP_APP_NAME),
    formatVersion: Number(raw?.formatVersion) || BACKUP_FORMAT_VERSION,
    type: raw?.type === 'automatic' ? 'automatic' : 'manual',
    createdAtIso: String(raw?.createdAtIso || new Date().toISOString()),
    createdAtMs: Number(raw?.createdAtMs) || Date.now(),
    authorUid: String(raw?.authorUid || ''),
    authorName: String(raw?.authorName || 'Administrador'),
    authorEmail: String(raw?.authorEmail || ''),
    sizeBytes: Number(raw?.sizeBytes) || 0,
    chunkCount: Number(raw?.chunkCount) || 1,
    counts,
    checksumSha256: String(raw?.checksumSha256 || ''),
  };
}

export async function listCloudBackups(
  appUser: AuthUser | null | undefined
): Promise<CloudBackupRecord[]> {
  assertAdminBackupAccess(appUser);
  if (!auth.currentUser) {
    throw new Error('Conecte sua conta Google administradora para listar backups em nuvem.');
  }

  try {
    const q = query(
      collection(db, BACKUPS_COLLECTION),
      orderBy('formatVersion', 'asc'),
      orderBy('createdAtMs', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToCloudBackupRecord(d.id, d.data() as Record<string, any>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, BACKUPS_COLLECTION);
  }
}

export async function deleteCloudBackupSnapshot(
  appUser: AuthUser | null | undefined,
  backupId: string
): Promise<void> {
  assertAdminBackupAccess(appUser);
  if (!auth.currentUser) {
    throw new Error('Conecte sua conta Google administradora para excluir backups em nuvem.');
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(backupId)) {
    throw new Error('Identificador de backup inválido.');
  }

  const chunksPath = `${BACKUPS_COLLECTION}/${backupId}/chunks`;
  let chunkDocs: { id: string }[] = [];
  try {
    const chunksSnap = await getDocs(
      query(collection(db, chunksPath), orderBy('index', 'asc'), limit(100))
    );
    chunkDocs = chunksSnap.docs.map((d) => ({ id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  try {
    const batch = writeBatch(db);
    for (const c of chunkDocs) {
      batch.delete(doc(db, chunksPath, c.id));
    }
    batch.delete(doc(db, BACKUPS_COLLECTION, backupId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${BACKUPS_COLLECTION}/${backupId}`);
  }

  await recordBackupAudit(
      appUser,
      'delete_cloud_backup',
      `Backup em nuvem "${backupId}" excluído pelo administrador.`,
      backupId
  );
}

export async function enforceCloudBackupRetention(
  appUser: AuthUser | null | undefined
): Promise<number> {
  assertAdminBackupAccess(appUser);
  if (!auth.currentUser) return 0;

  const all = await listCloudBackups(appUser);
  const keepIds = computeAutomaticRetentionKeepSet(all);
  const toDelete = all.filter((r) => r.type === 'automatic' && !keepIds.has(r.id));

  for (const oldAuto of toDelete) {
    await deleteCloudBackupSnapshot(appUser, oldAuto.id);
  }
  return toDelete.length;
}

export async function saveCloudBackupSnapshot(
  appUser: AuthUser | null | undefined,
  type: CloudBackupType,
  options?: { auditPurpose?: 'cloud' | 'safety' }
): Promise<{ record: CloudBackupRecord; prunedCount: number }> {
  assertAdminBackupAccess(appUser);
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('Conecte sua conta Google administradora para salvar backup na nuvem.');
  }

  const envelope = await createFullBackupEnvelope(appUser, {
    source: 'firebase_cloud',
    cloudBackupType: type,
    purpose: options?.auditPurpose || 'cloud',
  });

  const serialized = JSON.stringify(envelope);
  const sizeBytes = new TextEncoder().encode(serialized).length;
  const chunks = splitIntoChunks(serialized);

  if (chunks.length > 99) {
    throw new Error(
      'O snapshot excedeu o limite máximo suportado para gravação particionada no Firestore.'
    );
  }

  const nowMs = Date.now();
  const backupId = `bkp_${type}_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
  const backupRef = doc(db, BACKUPS_COLLECTION, backupId);

  const metadataDoc = {
    appName: BACKUP_APP_NAME.slice(0, 120),
    formatVersion: BACKUP_FORMAT_VERSION,
    type,
    createdAtIso: envelope.exportedAt.slice(0, 40),
    createdAtMs: nowMs,
    authorUid: fbUser.uid,
    authorName: (appUser.name || fbUser.displayName || appUser.email).slice(0, 120),
    authorEmail: (appUser.email || fbUser.email || 'admin').slice(0, 160),
    sizeBytes,
    chunkCount: chunks.length,
    counts: envelope.metadata.counts,
    checksumSha256: envelope.metadata.checksumSha256,
    createdAt: serverTimestamp(),
  };

  try {
    // Firestore batch supports up to 500 ops; chunkCount <= 99 fits comfortably in 1 atomic batch
    // so parent doc and all chunks satisfy existsAfter(...) together.
    const batch = writeBatch(db);
    batch.set(backupRef, metadataDoc);
    chunks.forEach((chunkText, index) => {
      const chunkId = `chunk_${String(index).padStart(4, '0')}`;
      const chunkRef = doc(db, `${BACKUPS_COLLECTION}/${backupId}/chunks`, chunkId);
      batch.set(chunkRef, {
        backupId,
        authorUid: fbUser.uid,
        index,
        data: chunkText,
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${BACKUPS_COLLECTION}/${backupId}`);
  }

  await recordBackupAudit(
    appUser,
    type === 'automatic' ? 'create_auto_cloud_backup' : 'create_cloud_backup',
    `Backup ${type === 'automatic' ? 'automático' : 'manual'} salvo na nuvem Firebase (${
      envelope.metadata.counts.bulletins
    } BDTs, ${chunks.length} bloco(s)).`,
    backupId
  );

  let prunedCount = 0;
  if (type === 'automatic') {
    prunedCount = await enforceCloudBackupRetention(appUser).catch(() => 0);
  }

  const record: CloudBackupRecord = {
    id: backupId,
    appName: metadataDoc.appName,
    formatVersion: metadataDoc.formatVersion,
    type,
    createdAtIso: metadataDoc.createdAtIso,
    createdAtMs: metadataDoc.createdAtMs,
    authorUid: metadataDoc.authorUid,
    authorName: metadataDoc.authorName,
    authorEmail: metadataDoc.authorEmail,
    sizeBytes: metadataDoc.sizeBytes,
    chunkCount: metadataDoc.chunkCount,
    counts: metadataDoc.counts,
    checksumSha256: metadataDoc.checksumSha256,
  };

  return { record, prunedCount };
}

export async function fetchCloudBackupSnapshot(
  appUser: AuthUser | null | undefined,
  backupId: string
): Promise<BackupPlainFileEnvelope> {
  assertAdminBackupAccess(appUser);
  if (!auth.currentUser) {
    throw new Error('Conecte sua conta Google administradora para baixar backups da nuvem.');
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(backupId)) {
    throw new Error('Identificador de backup inválido.');
  }

  const chunksPath = `${BACKUPS_COLLECTION}/${backupId}/chunks`;
  let assembled = '';
  try {
    const snap = await getDocs(
      query(collection(db, chunksPath), orderBy('index', 'asc'), limit(100))
    );
    if (snap.empty) {
      throw new Error('Os dados deste backup não foram encontrados na nuvem.');
    }
    const ordered = snap.docs
      .map((d) => d.data() as { index?: number; data?: string })
      .sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0));
    assembled = ordered.map((c) => c.data || '').join('');
  } catch (error) {
    if (error instanceof Error && error.message.includes('não foram encontrados')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(assembled);
  } catch {
    throw new Error('Snapshot corrompido na nuvem: JSON inválido.');
  }

  return validatePlainBackupEnvelope(parsed);
}

let autoBackupInFlight = false;

export async function runAutoCloudBackupIfDue(
  appUser: AuthUser | null | undefined
): Promise<{
  created: boolean;
  record?: CloudBackupRecord;
  /** Data (ms) do backup automático em nuvem mais recente, se houver. */
  latestAutoCreatedAtMs: number | null;
}> {
  if (!appUser || appUser.role !== 'admin' || !auth.currentUser || autoBackupInFlight) {
    return { created: false, latestAutoCreatedAtMs: null };
  }

  autoBackupInFlight = true;
  try {
    const existing = await listCloudBackups(appUser);
    const latestAuto = existing
      .filter((r) => r.type === 'automatic')
      .sort((a, b) => b.createdAtMs - a.createdAtMs)[0];

    const isDue = !latestAuto || Date.now() - latestAuto.createdAtMs >= AUTO_BACKUP_INTERVAL_MS;
    if (!isDue) {
      return { created: false, latestAutoCreatedAtMs: latestAuto.createdAtMs };
    }

    const { record } = await saveCloudBackupSnapshot(appUser, 'automatic');
    return { created: true, record, latestAutoCreatedAtMs: record.createdAtMs };
  } finally {
    autoBackupInFlight = false;
  }
}
