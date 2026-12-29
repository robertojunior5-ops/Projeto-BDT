export type CheckValue = 'S' | 'N' | 'A' | '';
export type TireColumn = 'DE' | 'DD' | 'TE' | 'TD' | 'ESTEPE';
export type FleetReleaseStatus = 'pendente' | 'liberado' | 'nao_liberado';
export type BulletinStatus = 'rascunho' | 'finalizado';
export type RoadSeverity = 'livre' | 'moderado' | 'critico' | 'desconhecido';
export type UserRole = 'admin' | 'gestor' | 'motorista';

export interface AccountUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  recoveryEmail?: string;
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface PasswordResetRequestItem {
  id: number;
  userId: number;
  name: string;
  email: string;
  role: UserRole;
  status: string;
  createdAt: string;
}

export interface TireRowDef {
  id: string;
  label: string;
}

export interface ChecklistItemDef {
  id: string;
  label: string;
}

export interface ChecklistSectionDef {
  id: string;
  title: string;
  items: ChecklistItemDef[];
}

export type VehiclePhotoView = 'frente' | 'lateralEsquerda' | 'lateralDireita' | 'traseira';
export type VehiclePerimeterPhotos = Record<VehiclePhotoView, string>;

export interface TrafficBulletin {
  id: string;
  ownerId: string;
  bulletinNumber: string;
  date: string;
  status: BulletinStatus;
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
  tires: Record<string, CheckValue>;
  checklist: Record<string, CheckValue>;
  vehiclePhotos: VehiclePerimeterPhotos;
  observations: string;
  fleetManagerSignature: string;
  fleetReleased: FleetReleaseStatus;
  /** Inspeção completa e salva (alerta some quando true). */
  inspectionDone?: boolean;
  notReleasedReason: string;
  residenceAddress: string;
  residenceDepartureTime: string;
  residenceDepartureKm: number;
  companyArrivalTime: string;
  companyArrivalKm: number;
  team: string;
  driverSignature: string;
  additionalObservations: string;
  createdByName?: string;
  createdByEmail?: string;
  updatedByName?: string;
  updatedByEmail?: string;
  updatedByRole?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BulletinTrip {
  id: string;
  ownerId: string;
  bulletinId: string;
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
  roadConditionSeverity: RoadSeverity;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DashboardViewMode = 'executiva' | 'timeline' | 'mestre_detalhe';

export interface DailyVehicleTripEntry extends BulletinTrip {
  bulletinNumber: string;
  bulletinStatus: BulletinStatus;
  driverName: string;
  sector: string;
  plate: string;
  model: string;
  distanceKm: number;
}

export interface DailyVehicleBulletinSummary {
  id: string;
  bulletinNumber: string;
  date: string;
  status: BulletinStatus;
  driverName: string;
  sector: string;
  currentKm: number;
  fuelInitial: number;
  fuelFinal: number;
  refueled: boolean;
  refueledLiters: number;
  fleetReleased: FleetReleaseStatus;
  residenceAddress: string;
  residenceDepartureTime: string;
  residenceDepartureKm: number;
  companyArrivalTime: string;
  companyArrivalKm: number;
  tripCount: number;
  distanceKm: number;
  damageCount: number;
}

export interface DailyVehicleGroup {
  vehicleKey: string;
  plate: string;
  model: string;
  color: string;
  year: string;
  currentKm: number;
  fuelInitial: number;
  fuelFinal: number;
  totalRefueledLiters: number;
  drivers: string[];
  sectors: string[];
  bulletinCount: number;
  finalizedCount: number;
  draftCount: number;
  tripCount: number;
  totalDistanceKm: number;
  damageCount: number;
  firstDepartureTime: string;
  lastArrivalTime: string;
  bulletins: DailyVehicleBulletinSummary[];
  trips: DailyVehicleTripEntry[];
}

export interface DailyVehicleDashboardResponse {
  date: string;
  scope: 'all' | 'own';
  generatedAt: string;
  summary: {
    activeVehiclesCount: number;
    totalBulletins: number;
    totalTrips: number;
    totalDistanceKm: number;
    activeDriversCount: number;
    finalizedCount: number;
    draftCount: number;
  };
  vehicles: DailyVehicleGroup[];
}

export interface AdminReportFilters {
  plate: string;
  startDate: string;
  endDate: string;
  driverName: string;
  status: 'all' | BulletinStatus;
}

export interface AdminReportBulletinItem {
  bulletin: TrafficBulletin;
  trips: BulletinTrip[];
  distanceKm: number;
  damageCount: number;
}

export interface AdminReportSummary {
  totalBulletins: number;
  totalTrips: number;
  totalDistanceKm: number;
  totalDamages: number;
  finalizedCount: number;
  draftCount: number;
  releasedCount: number;
  notReleasedCount: number;
  pendingReleaseCount: number;
}

export interface AdminReportResponse {
  filters: AdminReportFilters;
  generatedAt: string;
  items: AdminReportBulletinItem[];
  summary: AdminReportSummary;
}

export interface AuditLogEntry {
  id: number;
  entityType: string;
  entityId: string;
  bulletinId: string;
  action: string;
  actorUserId: number;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  details: string;
  createdAt: string;
}

export const BACKUP_FORMAT_VERSION = 1 as const;
export const BACKUP_APP_NAME = 'Boletim Diário de Tráfego (BDT) - IATR Gestão em Frotas';

export interface BackupUserRecord {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  /** Opcionais para compatibilidade com backups antigos sem esses campos. */
  recoveryEmail?: string;
  mustChangePassword?: boolean;
  createdAt: string;
}

export interface BackupBulletinRecord extends TrafficBulletin {
  userId: number;
  ownerUid: string;
}

export interface BackupVehicleRecord {
  id: string;
  plate: string;
  model: string;
  color: string;
  year: string;
  lastKm: number;
  lastDate: string;
  bulletinCount: number;
}

export interface BackupSettingsRecord {
  themeId: string;
  lastDarkThemeId: string;
}

export interface BackupCollectionCounts {
  users: number;
  bulletins: number;
  trips: number;
  vehicles: number;
  auditLogs: number;
  settings: number;
}

export interface BackupDataPayload {
  users: BackupUserRecord[];
  bulletins: BackupBulletinRecord[];
  trips: BulletinTrip[];
  vehicles: BackupVehicleRecord[];
  auditLogs: AuditLogEntry[];
  settings: BackupSettingsRecord;
}

export interface BackupMetadata {
  appName: string;
  formatVersion: number;
  exportedAt: string;
  exportedBy: {
    uid: string;
    name: string;
    email: string;
    role: UserRole;
  };
  counts: BackupCollectionCounts;
  checksumSha256: string;
  source?: 'local_file' | 'firebase_cloud';
  cloudBackupType?: CloudBackupType;
}

export interface BackupPlainFileEnvelope {
  appName: string;
  formatVersion: number;
  encrypted: false;
  exportedAt: string;
  metadata: BackupMetadata;
  data: BackupDataPayload;
}

export interface BackupEncryptionSpec {
  algorithm: 'AES-GCM';
  kdf: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  salt: string;
  iv: string;
}

export interface BackupEncryptedFileEnvelope {
  appName: string;
  formatVersion: number;
  encrypted: true;
  exportedAt: string;
  encryption: BackupEncryptionSpec;
  ciphertext: string;
}

export type BackupFileEnvelope = BackupPlainFileEnvelope | BackupEncryptedFileEnvelope;

export type BackupImportMode = 'replace' | 'merge';

export interface BackupImportPreview {
  source: 'file' | 'cloud';
  fileName?: string;
  cloudBackupId?: string;
  wasEncrypted: boolean;
  metadata: BackupMetadata;
  payload: BackupPlainFileEnvelope;
}

export interface BackupImportResult {
  mode: BackupImportMode;
  appliedCounts: {
    usersAdded: number;
    usersUpdated: number;
    bulletinsAdded: number;
    bulletinsUpdated: number;
    bulletinsSkippedOlder: number;
    tripsAdded: number;
    tripsUpdated: number;
    tripsSkippedOlder: number;
    auditLogsAdded: number;
    settingsApplied: boolean;
  };
  message: string;
}

export type CloudBackupType = 'manual' | 'automatic';

export interface CloudBackupRecord {
  id: string;
  appName: string;
  formatVersion: number;
  type: CloudBackupType;
  createdAtIso: string;
  createdAtMs: number;
  authorUid: string;
  authorName: string;
  authorEmail: string;
  sizeBytes: number;
  chunkCount: number;
  counts: BackupCollectionCounts;
  checksumSha256: string;
}

export type BackupAuditAction =
  | 'export_backup'
  | 'import_backup'
  | 'restore_backup'
  | 'create_cloud_backup'
  | 'create_auto_cloud_backup'
  | 'download_cloud_backup'
  | 'delete_cloud_backup'
  | 'create_server_backup'
  | 'download_server_backup';

/** Metadados de um backup automático do servidor (sem o payload). */
export interface ServerBackupRecord {
  id: number;
  createdAt: string;
  sizeBytes: number;
  checksum: string;
}
