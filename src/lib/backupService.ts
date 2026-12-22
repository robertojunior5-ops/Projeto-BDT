import {
  BACKUP_APP_NAME,
  BACKUP_FORMAT_VERSION,
  type BackupAuditAction,
  type BackupCollectionCounts,
  type BackupDataPayload,
  type BackupEncryptedFileEnvelope,
  type BackupFileEnvelope,
  type BackupImportMode,
  type BackupImportResult,
  type BackupPlainFileEnvelope,
  type CloudBackupType,
} from '../types';
import { authFetch, type AuthUser } from './authClient';
import { computeSha256Hex, encryptBackupPayload } from './backupCrypto';
import {
  type AppThemeId,
  isValidThemeId,
  LAST_DARK_THEME_STORAGE_KEY,
  readLastDarkThemeId,
  readStoredThemeId,
} from './theme';

export function assertAdminBackupAccess(user: AuthUser | null | undefined): asserts user is AuthUser {
  if (!user || user.role !== 'admin') {
    throw new Error('Permissão negada: apenas administradores podem acessar o sistema de backup.');
  }
}

export function buildBackupFilename(date = new Date(), prefix = 'bdt-backup'): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${prefix}-${yyyy}-${mm}-${dd}-${hh}${min}.json`;
}

export function formatBackupSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computeCollectionCounts(data: BackupDataPayload): BackupCollectionCounts {
  return {
    users: Array.isArray(data.users) ? data.users.length : 0,
    bulletins: Array.isArray(data.bulletins) ? data.bulletins.length : 0,
    trips: Array.isArray(data.trips) ? data.trips.length : 0,
    vehicles: Array.isArray(data.vehicles) ? data.vehicles.length : 0,
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs.length : 0,
    settings: data.settings ? 1 : 0,
  };
}

export async function createFullBackupEnvelope(
  user: AuthUser | null | undefined,
  options?: {
    source?: 'local_file' | 'firebase_cloud';
    cloudBackupType?: CloudBackupType;
    purpose?: 'file' | 'cloud' | 'safety';
    recordAudit?: boolean;
  }
): Promise<BackupPlainFileEnvelope> {
  assertAdminBackupAccess(user);

  const params = new URLSearchParams();
  if (options?.purpose) params.set('purpose', options.purpose);

  const resp = await authFetch(`/api/admin/backup/export?${params.toString()}`);
  const raw = await resp.json().catch(() => ({}));
  if (!resp.ok || !raw?.snapshot) {
    throw new Error(raw?.error || 'Não foi possível coletar os dados do sistema para backup.');
  }

  const data: BackupDataPayload = {
    users: Array.isArray(raw.snapshot.users) ? raw.snapshot.users : [],
    bulletins: Array.isArray(raw.snapshot.bulletins) ? raw.snapshot.bulletins : [],
    trips: Array.isArray(raw.snapshot.trips) ? raw.snapshot.trips : [],
    vehicles: Array.isArray(raw.snapshot.vehicles) ? raw.snapshot.vehicles : [],
    auditLogs: Array.isArray(raw.snapshot.auditLogs) ? raw.snapshot.auditLogs : [],
    settings: {
      themeId: readStoredThemeId(),
      lastDarkThemeId: readLastDarkThemeId(),
    },
  };

  const exportedAt = typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString();
  const counts = computeCollectionCounts(data);
  const checksumSha256 = await computeSha256Hex(JSON.stringify(data));

  return {
    appName: BACKUP_APP_NAME,
    formatVersion: BACKUP_FORMAT_VERSION,
    encrypted: false,
    exportedAt,
    metadata: {
      appName: BACKUP_APP_NAME,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt,
      exportedBy: {
        uid: user.uid,
        name: user.name || user.email,
        email: user.email,
        role: user.role,
      },
      counts,
      checksumSha256,
      source: options?.source || 'local_file',
      ...(options?.cloudBackupType ? { cloudBackupType: options.cloudBackupType } : {}),
    },
    data,
  };
}

export function triggerJsonDownload(payload: unknown, fileName: string): void {
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportBackupToFile(
  user: AuthUser | null | undefined,
  password?: string
): Promise<{ fileName: string; envelope: BackupPlainFileEnvelope; encrypted: boolean }> {
  assertAdminBackupAccess(user);

  const plainEnvelope = await createFullBackupEnvelope(user, {
    source: 'local_file',
    purpose: 'file',
    recordAudit: true,
  });

  const trimmedPassword = (password || '').trim();
  const fileName = buildBackupFilename(new Date(plainEnvelope.exportedAt));

  if (trimmedPassword.length > 0) {
    const encryptedEnvelope = await encryptBackupPayload(plainEnvelope, trimmedPassword);
    triggerJsonDownload(encryptedEnvelope, fileName);
    return { fileName, envelope: plainEnvelope, encrypted: true };
  }

  triggerJsonDownload(plainEnvelope, fileName);
  return { fileName, envelope: plainEnvelope, encrypted: false };
}

export function parseRawBackupJson(rawText: string): BackupFileEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Arquivo inválido: o conteúdo não é um JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Arquivo inválido: estrutura raiz incompatível com backup do BDT.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(
      `Versão de backup não suportada (${String(obj.formatVersion ?? 'desconhecida')}). Esperado: versão ${BACKUP_FORMAT_VERSION}.`
    );
  }

  if (obj.encrypted === true) {
    if (typeof obj.ciphertext !== 'string' || !obj.encryption || typeof obj.encryption !== 'object') {
      throw new Error('Arquivo criptografado inválido: estrutura de cifragem incompleta.');
    }
    return obj as unknown as BackupEncryptedFileEnvelope;
  }

  if (obj.encrypted === false || (obj.data && obj.metadata)) {
    return obj as unknown as BackupPlainFileEnvelope;
  }

  throw new Error('Arquivo inválido: este JSON não corresponde a um backup do sistema BDT.');
}

export async function validatePlainBackupEnvelope(
  candidate: unknown
): Promise<BackupPlainFileEnvelope> {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('Backup inválido: objeto de dados ausente.');
  }

  const obj = candidate as Record<string, any>;
  if (obj.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(
      `Versão de backup incompatível (${String(obj.formatVersion ?? 'ausente')}). Esperado: ${BACKUP_FORMAT_VERSION}.`
    );
  }

  const data = obj.data;
  const metadata = obj.metadata;
  if (
    !data ||
    typeof data !== 'object' ||
    !Array.isArray(data.users) ||
    !Array.isArray(data.bulletins) ||
    !Array.isArray(data.trips) ||
    !Array.isArray(data.auditLogs)
  ) {
    throw new Error(
      'Backup inválido: coleções obrigatórias (usuários, boletins, deslocamentos ou auditoria) ausentes.'
    );
  }

  const normalizedData: BackupDataPayload = {
    users: data.users,
    bulletins: data.bulletins,
    trips: data.trips,
    vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
    auditLogs: data.auditLogs,
    settings:
      data.settings && typeof data.settings === 'object'
        ? {
            themeId: String(data.settings.themeId || 'claro-moderno'),
            lastDarkThemeId: String(data.settings.lastDarkThemeId || 'grafite-azul'),
          }
        : { themeId: 'claro-moderno', lastDarkThemeId: 'grafite-azul' },
  };

  const actualCounts = computeCollectionCounts(normalizedData);
  const declaredCounts = metadata?.counts;
  if (
    !declaredCounts ||
    typeof declaredCounts !== 'object' ||
    declaredCounts.users !== actualCounts.users ||
    declaredCounts.bulletins !== actualCounts.bulletins ||
    declaredCounts.trips !== actualCounts.trips ||
    declaredCounts.vehicles !== actualCounts.vehicles ||
    declaredCounts.auditLogs !== actualCounts.auditLogs ||
    declaredCounts.settings !== actualCounts.settings
  ) {
    throw new Error(
      'Backup recusado: contagens obrigatórias ausentes ou divergentes dos registros.'
    );
  }

  if (
    typeof metadata?.checksumSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(metadata.checksumSha256)
  ) {
    throw new Error('Backup recusado: checksum SHA-256 obrigatório ausente ou inválido.');
  }
  const recomputed = await computeSha256Hex(JSON.stringify(normalizedData));
  if (recomputed !== metadata.checksumSha256.toLowerCase()) {
    throw new Error(
      'Falha de integridade (checksum SHA-256 divergente): o arquivo foi modificado ou está corrompido.'
    );
  }

  return {
    appName: String(obj.appName || metadata?.appName || BACKUP_APP_NAME),
    formatVersion: BACKUP_FORMAT_VERSION,
    encrypted: false,
    exportedAt: String(obj.exportedAt || metadata?.exportedAt || new Date().toISOString()),
    metadata: {
      appName: String(metadata?.appName || obj.appName || BACKUP_APP_NAME),
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt: String(metadata?.exportedAt || obj.exportedAt || new Date().toISOString()),
      exportedBy: metadata?.exportedBy || {
        uid: 'desconhecido',
        name: 'Administrador',
        email: 'admin',
        role: 'admin',
      },
      counts: actualCounts,
      checksumSha256: metadata.checksumSha256.toLowerCase(),
      source: metadata?.source || 'local_file',
      ...(metadata?.cloudBackupType ? { cloudBackupType: metadata.cloudBackupType } : {}),
    },
    data: normalizedData,
  };
}

export function applyRestoredSettings(
  settings: BackupDataPayload['settings'] | undefined,
  onSelectTheme?: (id: AppThemeId) => void
): boolean {
  if (!settings) return false;
  let applied = false;
  try {
    if (isValidThemeId(settings.lastDarkThemeId)) {
      window.localStorage.setItem(LAST_DARK_THEME_STORAGE_KEY, settings.lastDarkThemeId);
    }
    if (isValidThemeId(settings.themeId)) {
      if (onSelectTheme) {
        onSelectTheme(settings.themeId);
      } else {
        window.localStorage.setItem('bdt_theme_id', settings.themeId);
      }
      applied = true;
    }
  } catch {
    // ignore storage quota errors
  }
  return applied;
}

export async function executeBackupImport(
  user: AuthUser | null | undefined,
  params: {
    envelope: BackupPlainFileEnvelope;
    mode: BackupImportMode;
    source: 'file' | 'cloud';
    onSelectTheme?: (id: AppThemeId) => void;
  }
): Promise<BackupImportResult> {
  assertAdminBackupAccess(user);

  const settingsWillApply = Boolean(
    params.envelope.data.settings && isValidThemeId(params.envelope.data.settings.themeId)
  );

  const resp = await authFetch('/api/admin/backup/import', {
    method: 'POST',
    body: JSON.stringify({
      mode: params.mode,
      source: params.source,
      data: params.envelope.data,
      settingsApplied: settingsWillApply,
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Erro ao aplicar restauração de backup no servidor.');
  }

  applyRestoredSettings(params.envelope.data.settings, params.onSelectTheme);
  return data as BackupImportResult;
}

export async function recordBackupAudit(
  user: AuthUser | null | undefined,
  action: BackupAuditAction,
  details: string,
  entityId?: string
): Promise<void> {
  if (!user || user.role !== 'admin') {
    throw new Error('Permissão negada: apenas administradores podem registrar auditoria de backup.');
  }
  const resp = await authFetch('/api/admin/backup/audit', {
    method: 'POST',
    body: JSON.stringify({ action, details, entityId }),
  });
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new Error(data?.error || 'Falha ao registrar a auditoria da operação de backup.');
  }
}
