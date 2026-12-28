import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileJson,
  HardDriveDownload,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackupEncryptedFileEnvelope,
  BackupImportMode,
  BackupImportPreview,
  CloudBackupRecord,
  ServerBackupRecord,
} from '../types';
import { authFetch, type AuthUser } from '../lib/authClient';
import { decryptBackupEnvelope } from '../lib/backupCrypto';
import {
  buildBackupFilename,
  createFullBackupEnvelope,
  executeBackupImport,
  exportBackupToFile,
  formatBackupSize,
  parseRawBackupJson,
  recordBackupAudit,
  triggerJsonDownload,
  validatePlainBackupEnvelope,
} from '../lib/backupService';
import { firebaseProjectId, formatFirebaseErrorMessage } from '../lib/firebase';
import {
  computeAutomaticRetentionKeepSet,
  connectFirebaseGoogleAdmin,
  deleteCloudBackupSnapshot,
  disconnectFirebaseAdmin,
  fetchCloudBackupSnapshot,
  listCloudBackups,
  saveCloudBackupSnapshot,
  subscribeFirebaseAdminAuth,
  type FirebaseAdminSession,
} from '../lib/firebaseBackup';
import type { AppThemeId } from '../lib/theme';

interface BackupSectionProps {
  user: AuthUser;
  onSelectTheme: (id: AppThemeId) => void;
  onDataRestored: () => Promise<void> | void;
  autoBackupNotice?: string | null;
}

export function BackupSection({
  user,
  onSelectTheme,
  onDataRestored,
  autoBackupNotice,
}: BackupSectionProps) {
  const isAdmin = user.role === 'admin';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Model 1: File export/import state
  const [exportPassword, setExportPassword] = useState('');
  const [showExportPassword, setShowExportPassword] = useState(false);
  const [exportingFile, setExportingFile] = useState(false);

  const [pendingEncrypted, setPendingEncrypted] = useState<{
    fileName: string;
    envelope: BackupEncryptedFileEnvelope;
  } | null>(null);
  const [decryptPassword, setDecryptPassword] = useState('');
  const [showDecryptPassword, setShowDecryptPassword] = useState(false);
  const [decryptingFile, setDecryptingFile] = useState(false);

  // Shared preview & restore state (Model 1 & Model 2)
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [importMode, setImportMode] = useState<BackupImportMode>('merge');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [applyingRestore, setApplyingRestore] = useState(false);

  // Model 2: Firebase cloud backup state
  const [fbSession, setFbSession] = useState<FirebaseAdminSession | null>(null);
  const [connectingFb, setConnectingFb] = useState(false);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupRecord[]>([]);
  const [loadingCloudList, setLoadingCloudList] = useState(false);
  const [savingCloudBackup, setSavingCloudBackup] = useState(false);
  const [busyCloudId, setBusyCloudId] = useState<string | null>(null);
  const [confirmDeleteCloudId, setConfirmDeleteCloudId] = useState<string | null>(null);

  // Model 3: Server automatic backup state
  const [serverBackups, setServerBackups] = useState<ServerBackupRecord[]>([]);
  const [loadingServerList, setLoadingServerList] = useState(false);
  const [runningServerBackup, setRunningServerBackup] = useState(false);
  const [busyServerId, setBusyServerId] = useState<number | null>(null);

  // Feedback & errors
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    const unsub = subscribeFirebaseAdminAuth((session) => {
      setFbSession(session);
    });
    return unsub;
  }, [isAdmin]);

  const refreshCloudList = useCallback(async () => {
    if (!isAdmin || !fbSession) {
      setCloudBackups([]);
      return;
    }
    setLoadingCloudList(true);
    try {
      const list = await listCloudBackups(user);
      setCloudBackups(list);
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setLoadingCloudList(false);
    }
  }, [isAdmin, fbSession, user]);

  useEffect(() => {
    void refreshCloudList();
  }, [refreshCloudList]);

  const clearBanners = () => {
    setErrorMsg(null);
    setFeedback(null);
  };

  // =========================================================================
  // Model 1 Handlers
  // =========================================================================
  const handleExportFile = async () => {
    clearBanners();
    setExportingFile(true);
    try {
      const { fileName, envelope, encrypted } = await exportBackupToFile(user, exportPassword);
      setExportPassword('');
      setFeedback(
        `Backup exportado com sucesso (${fileName}): ${envelope.metadata.counts.bulletins} BDT(s), ${
          envelope.metadata.counts.trips
        } deslocamento(s), ${envelope.metadata.counts.users} conta(s)${
          encrypted ? ' — protegido com criptografia AES-GCM + PBKDF2.' : '.'
        }`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao exportar arquivo de backup.');
    } finally {
      setExportingFile(false);
    }
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    clearBanners();
    setPendingEncrypted(null);
    setDecryptPassword('');
    setPreview(null);
    setConfirmChecked(false);

    try {
      const text = await file.text();
      const parsed = parseRawBackupJson(text);

      if (parsed.encrypted) {
        setPendingEncrypted({
          fileName: file.name,
          envelope: parsed,
        });
        return;
      }

      const validated = await validatePlainBackupEnvelope(parsed);
      setPreview({
        source: 'file',
        fileName: file.name,
        wasEncrypted: false,
        metadata: validated.metadata,
        payload: validated,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível ler ou validar o arquivo de backup.'
      );
    }
  };

  const handleDecryptPending = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    clearBanners();
    setDecryptingFile(true);

    try {
      const decrypted = await decryptBackupEnvelope(pendingEncrypted.envelope, decryptPassword);
      const validated = await validatePlainBackupEnvelope(decrypted);
      setPreview({
        source: 'file',
        fileName: pendingEncrypted.fileName,
        wasEncrypted: true,
        metadata: validated.metadata,
        payload: validated,
      });
      setPendingEncrypted(null);
      setDecryptPassword('');
      setConfirmChecked(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Senha incorreta ou arquivo corrompido ao descriptografar.'
      );
    } finally {
      setDecryptingFile(false);
    }
  };

  // =========================================================================
  // Shared Restore Handler (Model 1 Import & Model 2 Cloud Restore)
  // =========================================================================
  const handleConfirmApplyRestore = async () => {
    if (!preview || !confirmChecked) return;
    clearBanners();
    setApplyingRestore(true);

    try {
      // Mandatory safety backup before overwriting/modifying state
      const safetyEnvelope = await createFullBackupEnvelope(user, {
        source: 'local_file',
        purpose: 'safety',
      });
      const safetyFileName = buildBackupFilename(new Date(), 'bdt-backup-seguranca');
      triggerJsonDownload(safetyEnvelope, safetyFileName);

      let cloudSafetySaved = false;
      let cloudSafetyWarning = '';
      if (fbSession) {
        try {
          await saveCloudBackupSnapshot(user, 'manual', { auditPurpose: 'safety' });
          cloudSafetySaved = true;
        } catch (err) {
          cloudSafetyWarning =
            err instanceof Error ? ` Aviso: backup de segurança na nuvem falhou (${err.message}).` : '';
        }
      }

      const result = await executeBackupImport(user, {
        envelope: preview.payload,
        mode: importMode,
        source: preview.source,
        onSelectTheme,
      });

      await onDataRestored();
      if (fbSession) {
        void refreshCloudList();
      }

      setPreview(null);
      setConfirmChecked(false);
      setFeedback(
        `${result.message} Backup de segurança do estado anterior salvo automaticamente (${safetyFileName}${
          cloudSafetySaved ? ' e na nuvem Firebase' : ''
        }).${cloudSafetyWarning}`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao aplicar restauração de backup.'
      );
    } finally {
      setApplyingRestore(false);
    }
  };

  // =========================================================================
  // Model 2 Handlers (Firebase Cloud)
  // =========================================================================
  const handleConnectFirebase = async () => {
    clearBanners();
    setConnectingFb(true);
    try {
      const session = await connectFirebaseGoogleAdmin(user);
      setFbSession(session);
      setFeedback(`Conta Google conectada ao Firebase: ${session.email}.`);
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setConnectingFb(false);
    }
  };

  const handleDisconnectFirebase = async () => {
    clearBanners();
    try {
      await disconnectFirebaseAdmin();
      setFbSession(null);
      setCloudBackups([]);
      setFeedback('Sessão Google do backup em nuvem desconectada.');
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    }
  };

  const handleSaveCloudNow = async () => {
    clearBanners();
    setSavingCloudBackup(true);
    try {
      const { record } = await saveCloudBackupSnapshot(user, 'manual');
      await refreshCloudList();
      setFeedback(
        `Backup em nuvem salvo (${formatBackupSize(record.sizeBytes)} · ${
          record.counts.bulletins
        } BDTs, ${record.counts.trips} deslocamentos).`
      );
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setSavingCloudBackup(false);
    }
  };

  const handleDownloadCloudBackup = async (item: CloudBackupRecord) => {
    clearBanners();
    setBusyCloudId(item.id);
    try {
      const envelope = await fetchCloudBackupSnapshot(user, item.id);
      const fileName = buildBackupFilename(new Date(item.createdAtMs));
      triggerJsonDownload(envelope, fileName);
      await recordBackupAudit(
        user,
        'download_cloud_backup',
        `Snapshot em nuvem "${item.id}" baixado em arquivo JSON (${fileName}).`,
        item.id
      );
      setFeedback(`Snapshot da nuvem baixado no formato JSON padrão (${fileName}).`);
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setBusyCloudId(null);
    }
  };

  const handlePrepareCloudRestore = async (item: CloudBackupRecord) => {
    clearBanners();
    setBusyCloudId(item.id);
    setPendingEncrypted(null);
    setConfirmChecked(false);
    try {
      const envelope = await fetchCloudBackupSnapshot(user, item.id);
      setPreview({
        source: 'cloud',
        cloudBackupId: item.id,
        wasEncrypted: false,
        metadata: envelope.metadata,
        payload: envelope,
      });
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setBusyCloudId(null);
    }
  };

  const handleDeleteCloudBackup = async (item: CloudBackupRecord) => {
    clearBanners();
    setBusyCloudId(item.id);
    try {
      await deleteCloudBackupSnapshot(user, item.id);
      setConfirmDeleteCloudId(null);
      await refreshCloudList();
      setFeedback('Backup em nuvem excluído com sucesso.');
    } catch (err) {
      setErrorMsg(formatFirebaseErrorMessage(err));
    } finally {
      setBusyCloudId(null);
    }
  };

  // =========================================================================
  // Model 3 Handlers (Server Automatic Backup)
  // =========================================================================
  const refreshServerList = useCallback(async () => {
    if (!isAdmin) {
      setServerBackups([]);
      return;
    }
    setLoadingServerList(true);
    try {
      const resp = await authFetch('/api/admin/backup/server');
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível listar os backups do servidor.');
      }
      setServerBackups(Array.isArray(data?.backups) ? data.backups : []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao listar backups do servidor.'
      );
    } finally {
      setLoadingServerList(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void refreshServerList();
  }, [refreshServerList]);

  const handleRunServerBackup = async () => {
    clearBanners();
    setRunningServerBackup(true);
    try {
      const resp = await authFetch('/api/admin/backup/server/run', { method: 'POST' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível gerar o backup do servidor.');
      }
      await refreshServerList();
      setFeedback(
        data?.backup
          ? `Backup do servidor gerado (${formatBackupSize(data.backup.sizeBytes)}), criptografado com AES-256-GCM.`
          : 'Backup do servidor gerado.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao gerar backup do servidor.'
      );
    } finally {
      setRunningServerBackup(false);
    }
  };

  const handleDownloadServerBackup = async (item: ServerBackupRecord) => {
    clearBanners();
    setBusyServerId(item.id);
    try {
      const resp = await authFetch(`/api/admin/backup/server/${item.id}/download`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || 'Não foi possível baixar o backup do servidor.');
      }
      const envelope = await resp.json();
      const validated = await validatePlainBackupEnvelope(envelope);
      const fileName = buildBackupFilename(new Date(item.createdAt), 'bdt-backup-servidor');
      triggerJsonDownload(validated, fileName);
      setFeedback(
        `Backup do servidor baixado e validado (${fileName}). Para restaurar, importe esse arquivo no Modelo 1.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao baixar backup do servidor.'
      );
    } finally {
      setBusyServerId(null);
    }
  };

  const handlePrepareServerRestore = async (item: ServerBackupRecord) => {
    clearBanners();
    setBusyServerId(item.id);
    setPendingEncrypted(null);
    setConfirmChecked(false);
    try {
      const resp = await authFetch(`/api/admin/backup/server/${item.id}/download`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || 'Não foi possível baixar o backup do servidor.');
      }
      const envelope = await validatePlainBackupEnvelope(await resp.json());
      setPreview({
        source: 'file',
        fileName: `Backup do servidor de ${new Date(item.createdAt).toLocaleString('pt-BR')}`,
        wasEncrypted: false,
        metadata: envelope.metadata,
        payload: envelope,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao preparar restauração do servidor.'
      );
    } finally {
      setBusyServerId(null);
    }
  };

  const retainedAutoIds = computeAutomaticRetentionKeepSet(cloudBackups);

  if (!isAdmin) {
    return null;
  }

  return (
    <section className="bdt-panel rounded-lg p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b bdt-border">
        <div className="space-y-1">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <DatabaseBackup
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--accent-soft-text)' }}
            />
            <span>Backup e Restauração (Administrador)</span>
          </h2>
          <p className="text-xs bdt-text-muted">
            Exporte ou restaure todos os dados do sistema (BDTs, inspeções, fotos de perímetro,
            deslocamentos, veículos, contas, auditoria e tema) via arquivo local ou nuvem Firebase.
          </p>
        </div>

        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold self-start sm:self-center shrink-0"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent-soft-text)',
          }}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Acesso Restrito: Admin</span>
        </span>
      </div>

      {autoBackupNotice && (
        <div className="bdt-panel-subtle p-3 rounded-md text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
          <span>{autoBackupNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {feedback && (
        <div className="bdt-panel-subtle p-3 rounded-md text-xs flex items-start gap-2 border border-emerald-500/30">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODELO 1 — EXPORTAR / IMPORTAR ARQUIVO JSON                          */}
      {/* ===================================================================== */}
      <div className="bdt-panel-subtle rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
            <h3 className="text-sm font-semibold">Modelo 1 — Arquivo JSON Local</h3>
          </div>
          <span className="text-[11px] font-mono bdt-text-muted">
            AES-256-GCM + PBKDF2 opcional
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Export Card */}
          <div className="bdt-panel rounded-md p-4 space-y-3">
            <div className="text-xs font-semibold">Exportar backup completo</div>
            <p className="text-xs bdt-text-secondary leading-relaxed">
              Gera um único arquivo <span className="font-mono">.json</span> com metadados,
              contagens por coleção e integridade SHA-256.
            </p>

            <div>
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Senha opcional de criptografia (deixe vazio para arquivo aberto)
              </label>
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 bdt-text-muted absolute left-3 pointer-events-none" />
                <input
                  type={showExportPassword ? 'text' : 'password'}
                  value={exportPassword}
                  onChange={(e) => setExportPassword(e.target.value)}
                  placeholder="Senha opcional (mín. 10 caracteres)"
                  autoComplete="new-password"
                  className="w-full pl-9 pr-11 py-2 bdt-input rounded-md"
                />
                <button
                  type="button"
                  onClick={() => setShowExportPassword((v) => !v)}
                  aria-label={showExportPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-1 p-2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center bdt-text-muted hover:opacity-80"
                >
                  {showExportPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-1 text-[11px] bdt-text-muted">
                A senha nunca é salva no arquivo; salt e IV são aleatórios a cada exportação. Mínimo de 10 caracteres; espaços no início/fim são ignorados.
              </p>
            </div>

            <button
              type="button"
              disabled={exportingFile}
              onClick={handleExportFile}
              className="w-full sm:w-auto bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors"
            >
              <HardDriveDownload className="w-4 h-4 shrink-0" />
              <span>{exportingFile ? 'Exportando...' : 'Exportar backup'}</span>
            </button>
          </div>

          {/* Import Card */}
          <div className="bdt-panel rounded-md p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-xs font-semibold">Importar backup de arquivo</div>
              <p className="text-xs bdt-text-secondary leading-relaxed">
                Selecione um arquivo <span className="font-mono">bdt-backup-*.json</span> para
                validar estrutura, contagens, senha (se criptografado) e visualizar a prévia antes de
                aplicar.
              </p>
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileSelected}
                className="hidden"
                aria-label="Selecionar arquivo JSON de backup"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto bdt-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Importar backup</span>
              </button>
            </div>
          </div>
        </div>

        {/* Encrypted File Password Prompt */}
        {pendingEncrypted && (
          <form
            onSubmit={handleDecryptPending}
            className="bdt-panel rounded-md p-4 border-2 space-y-3"
            style={{ borderColor: 'var(--accent)' }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
              <span>
                Arquivo criptografado selecionado: <span className="font-mono">{pendingEncrypted.fileName}</span>
              </span>
            </div>
            <p className="text-xs bdt-text-secondary">
              Informe a senha usada na exportação para descriptografar e visualizar a prévia do backup.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 flex items-center">
                <input
                  type={showDecryptPassword ? 'text' : 'password'}
                  required
                  value={decryptPassword}
                  onChange={(e) => setDecryptPassword(e.target.value)}
                  placeholder="Digite a senha do backup"
                  className="w-full pl-3 pr-11 py-2 bdt-input rounded-md"
                />
                <button
                  type="button"
                  onClick={() => setShowDecryptPassword((v) => !v)}
                  aria-label={showDecryptPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-1 p-2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center bdt-text-muted"
                >
                  {showDecryptPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              <button
                type="submit"
                disabled={decryptingFile}
                className="bdt-btn-primary px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60"
              >
                {decryptingFile ? 'Descriptografando...' : 'Desbloquear Prévia'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingEncrypted(null);
                  setDecryptPassword('');
                }}
                className="bdt-btn-secondary px-4 py-2 text-xs font-medium rounded-md"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {/* Shared Restore Preview & Explicit Confirmation (for Model 1 & Model 2) */}
        {preview && (
          <div
            className="bdt-panel rounded-lg p-4 sm:p-5 border-2 space-y-4"
            style={{ borderColor: 'var(--accent)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b bdt-border">
              <div>
                <div className="text-xs font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                  Prévia de Restauração ({preview.source === 'cloud' ? 'Nuvem Firebase' : 'Arquivo JSON'})
                </div>
                <h4 className="text-sm font-bold mt-0.5">
                  {preview.fileName || `Snapshot ${preview.cloudBackupId}`}
                </h4>
              </div>
              <span className="text-xs font-mono bdt-text-muted">
                Versão {preview.metadata.formatVersion} ·{' '}
                {preview.wasEncrypted ? 'Criptografado (AES-GCM)' : 'JSON padrão'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Boletins (BDTs)</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.bulletins}
                </div>
              </div>
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Deslocamentos</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.trips}
                </div>
              </div>
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Veículos</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.vehicles}
                </div>
              </div>
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Contas/Perfis</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.users}
                </div>
              </div>
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Auditoria</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.auditLogs}
                </div>
              </div>
              <div className="bdt-panel-subtle rounded p-2.5">
                <div className="bdt-text-muted text-[11px]">Config./Tema</div>
                <div className="font-mono font-bold text-base tabular-nums">
                  {preview.metadata.counts.settings}
                </div>
              </div>
            </div>

            <div className="text-xs bdt-text-secondary flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Exportado em:{' '}
                <strong className="font-mono">
                  {new Date(preview.metadata.exportedAt).toLocaleString('pt-BR')}
                </strong>
              </span>
              <span>
                Autor: <strong>{preview.metadata.exportedBy.name}</strong> (
                {preview.metadata.exportedBy.email})
              </span>
            </div>

            {(() => {
              const snapshotBytes = new TextEncoder().encode(
                JSON.stringify(preview.payload.data)
              ).length;
              const restoreLimitBytes = 60 * 1024 * 1024;
              const nearLimit = snapshotBytes > restoreLimitBytes * 0.8;
              return (
                <div
                  className={
                    nearLimit
                      ? 'p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md text-xs text-amber-900 dark:text-amber-200'
                      : 'text-xs bdt-text-secondary'
                  }
                >
                  Tamanho do snapshot: <strong>{formatBackupSize(snapshotBytes)}</strong> ·
                  limite de restauração: {formatBackupSize(restoreLimitBytes)}.
                  {nearLimit &&
                    ' Atenção: o snapshot está próximo (ou acima) do limite de restauração; fotos de perímetro são o principal fator de crescimento.'}
                </div>
              );
            })()}

            {/* Replace vs Merge Mode Selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold">Modo de aplicação</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className="bdt-panel-subtle rounded-md p-3 cursor-pointer flex items-start gap-2.5 border min-h-[44px]"
                  style={{
                    borderColor: importMode === 'merge' ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <input
                    type="radio"
                    name="backupImportMode"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                    className="mt-0.5 shrink-0"
                  />
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold">Mesclar por ID</div>
                    <p className="bdt-text-secondary leading-relaxed">
                      Regra: registros novos são adicionados; em conflito de ID (ou e-mail/UID de
                      usuário), <strong>vence o registro mais recente</strong> (comparando{' '}
                      <span className="font-mono">updatedAt/createdAt</span>). Registros atuais
                      ausentes no backup são mantidos.
                    </p>
                  </div>
                </label>

                <label
                  className="bdt-panel-subtle rounded-md p-3 cursor-pointer flex items-start gap-2.5 border min-h-[44px]"
                  style={{
                    borderColor:
                      importMode === 'replace' ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <input
                    type="radio"
                    name="backupImportMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="mt-0.5 shrink-0"
                  />
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-amber-700 dark:text-amber-300">
                      Substituir tudo
                    </div>
                    <p className="bdt-text-secondary leading-relaxed">
                      Apaga boletins, deslocamentos, auditoria e contas não atuais e restaura
                      exatamente o conteúdo deste backup (mantendo sua sessão de admin ativa).
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md text-xs text-amber-900 dark:text-amber-200">
              Proteção automática: antes de aplicar a restauração, o sistema irá gerar e baixar
              automaticamente um <strong>backup de segurança</strong> do estado atual (e salvar na
              nuvem, se conectada).
            </div>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer min-h-[44px] py-1">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 shrink-0"
              />
              <span>
                Confirmo explicitamente a restauração no modo{' '}
                <strong>{importMode === 'replace' ? 'Substituir tudo' : 'Mesclar'}</strong> após
                revisar as contagens da prévia acima.
              </span>
            </label>

            <div className="flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                disabled={applyingRestore}
                onClick={() => {
                  setPreview(null);
                  setConfirmChecked(false);
                }}
                className="bdt-btn-secondary px-4 py-2 text-xs font-medium rounded-md"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!confirmChecked || applyingRestore}
                onClick={handleConfirmApplyRestore}
                className="bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>
                  {applyingRestore
                    ? 'Criando backup de segurança e restaurando...'
                    : 'Confirmar e Restaurar'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODELO 2 — BACKUP EM NUVEM (FIREBASE FIRESTORE)                       */}
      {/* ===================================================================== */}
      <div className="bdt-panel-subtle rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
              <h3 className="text-sm font-semibold">Modelo 2 — Backup em Nuvem (Firebase)</h3>
            </div>
            <p className="text-xs bdt-text-muted">
              Projeto <span className="font-mono">{firebaseProjectId}</span> · Coleção{' '}
              <span className="font-mono">backups</span> · Backup automático a cada 24h ao abrir o
              app (retenção: 7 diários e 4 semanais automáticos; manuais preservados).
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Atenção: o backup em nuvem (Firebase) <strong>não é criptografado</strong> — a
                proteção é só o controle de acesso da conta Google. A cópia criptografada é o
                backup automático do servidor (Modelo 3, abaixo).
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fbSession ? (
              <>
                <button
                  type="button"
                  disabled={savingCloudBackup}
                  onClick={handleSaveCloudNow}
                  className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors"
                >
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>
                    {savingCloudBackup ? 'Salvando na nuvem...' : 'Salvar backup em nuvem agora'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={loadingCloudList}
                  onClick={() => void refreshCloudList()}
                  aria-label="Atualizar histórico na nuvem"
                  className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingCloudList ? 'animate-spin' : ''}`} />
                  <span>Atualizar</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connectingFb}
                onClick={handleConnectFirebase}
                className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors"
              >
                <Cloud className="w-4 h-4 shrink-0" />
                <span>
                  {connectingFb ? 'Conectando...' : 'Conectar Conta Google (Firebase)'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Firebase Auth Session Banner */}
        <div className="bdt-panel rounded-md p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          {fbSession ? (
            <>
              <div className="space-y-0.5">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Firebase conectado
                </span>{' '}
                · <span className="font-mono">{fbSession.email}</span>
              </div>
              <button
                type="button"
                onClick={handleDisconnectFirebase}
                className="bdt-btn-secondary px-3 py-1.5 text-xs font-medium rounded-md self-start sm:self-center"
              >
                Desconectar Google
              </button>
            </>
          ) : (
            <span className="bdt-text-secondary">
              Conecte a conta Google administradora autorizada nas regras do Firestore para gravar,
              listar e restaurar backups em nuvem automaticamente.
            </span>
          )}
        </div>

        {/* Cloud Backup History */}
        {fbSession && (
          <div className="bdt-panel rounded-md overflow-hidden">
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y bdt-border">
              {loadingCloudList ? (
                <div className="p-6 text-center text-xs bdt-text-muted">
                  Carregando histórico de backups em nuvem...
                </div>
              ) : cloudBackups.length === 0 ? (
                <div className="p-6 text-center text-xs bdt-text-muted">
                  Nenhum backup em nuvem registrado ainda.
                </div>
              ) : (
                cloudBackups.map((item) => {
                  const isBusy = busyCloudId === item.id;
                  const isConfirmingDel = confirmDeleteCloudId === item.id;
                  const isAutoRetained = item.type === 'automatic' && retainedAutoIds.has(item.id);
                  return (
                    <div key={item.id} className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono font-semibold tabular-nums">
                            {new Date(item.createdAtMs).toLocaleString('pt-BR')}
                          </div>
                          <div className="bdt-text-muted mt-0.5">
                            Por {item.authorName} ({item.authorEmail})
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold shrink-0 ${
                            item.type === 'automatic'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {item.type === 'automatic'
                            ? isAutoRetained
                              ? 'Automático (Retido)'
                              : 'Automático'
                            : 'Manual'}
                        </span>
                      </div>

                      <div className="bdt-panel-subtle rounded p-2.5 flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums">
                        <span>{formatBackupSize(item.sizeBytes)}</span>
                        <span>· {item.counts.bulletins} BDTs</span>
                        <span>· {item.counts.trips} desloc.</span>
                        <span>· {item.counts.users} contas</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePrepareCloudRestore(item)}
                          className="bdt-btn-primary inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-semibold rounded-md disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restaurar</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDownloadCloudBackup(item)}
                          className="bdt-btn-secondary inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Baixar</span>
                        </button>
                        {isConfirmingDel ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteCloudBackup(item)}
                            className="px-2 py-2 min-h-[44px] text-xs font-semibold rounded-md bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteCloudId(item.id)}
                            className="bdt-btn-secondary inline-flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md text-red-700 dark:text-red-400 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        )}
                      </div>
                      {isConfirmingDel && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCloudId(null)}
                          className="w-full bdt-btn-secondary py-2 text-xs rounded-md"
                        >
                          Cancelar exclusão
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bdt-panel-subtle border-x-0 border-t-0 font-semibold bdt-text-secondary">
                    <th className="py-2.5 px-4">Data / Hora</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Tamanho</th>
                    <th className="py-2.5 px-3">Contagens</th>
                    <th className="py-2.5 px-3">Autor</th>
                    <th className="py-2.5 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y bdt-border">
                  {loadingCloudList ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center bdt-text-muted">
                        Carregando histórico de backups em nuvem...
                      </td>
                    </tr>
                  ) : cloudBackups.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center bdt-text-muted">
                        Nenhum backup em nuvem registrado ainda.
                      </td>
                    </tr>
                  ) : (
                    cloudBackups.map((item) => {
                      const isBusy = busyCloudId === item.id;
                      const isConfirmingDel = confirmDeleteCloudId === item.id;
                      return (
                        <tr key={item.id}>
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                            {new Date(item.createdAtMs).toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                item.type === 'automatic'
                                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {item.type === 'automatic' ? 'Automático' : 'Manual'}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                            {formatBackupSize(item.sizeBytes)}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums bdt-text-secondary whitespace-nowrap">
                            {item.counts.bulletins} BDTs · {item.counts.trips} desloc. ·{' '}
                            {item.counts.users} contas · {item.counts.vehicles} veíc.
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium">{item.authorName}</div>
                            <div className="bdt-text-muted font-mono text-[11px]">
                              {item.authorEmail}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePrepareCloudRestore(item)}
                                className="bdt-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Restaurar</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDownloadCloudBackup(item)}
                                className="bdt-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded disabled:opacity-50"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Baixar</span>
                              </button>
                              {isConfirmingDel ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteCloudBackup(item)}
                                    className="px-2.5 py-1.5 text-xs font-semibold rounded bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCloudId(null)}
                                    className="bdt-btn-secondary px-2 py-1.5 text-xs rounded"
                                  >
                                    Cancelar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCloudId(item.id)}
                                  className="bdt-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded text-red-700 dark:text-red-400 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Excluir</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODELO 3 — BACKUP AUTOMÁTICO DO SERVIDOR (CRIPTOGRAFADO)              */}
      {/* ===================================================================== */}
      <div className="bdt-panel-subtle rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-soft-text)' }} />
              <h3 className="text-sm font-semibold">
                Modelo 3 — Backup Automático do Servidor (Criptografado)
              </h3>
            </div>
            <p className="text-xs bdt-text-muted">
              Gerado pelo próprio servidor a cada 24h, mesmo sem ninguém abrir o sistema.
              Snapshot completo criptografado com AES-256-GCM, retenção dos últimos 14.
              Baixe um backup para restaurar pelo Modelo 1, ou restaure direto daqui.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningServerBackup}
              onClick={handleRunServerBackup}
              className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors"
            >
              <DatabaseBackup className="w-4 h-4 shrink-0" />
              <span>{runningServerBackup ? 'Gerando...' : 'Gerar backup do servidor agora'}</span>
            </button>
            <button
              type="button"
              disabled={loadingServerList}
              onClick={() => void refreshServerList()}
              aria-label="Atualizar backups do servidor"
              className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md"
            >
              <RefreshCw className={`w-4 h-4 ${loadingServerList ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        <div className="bdt-panel rounded-md overflow-hidden">
          {loadingServerList ? (
            <div className="p-6 text-center text-xs bdt-text-muted">
              Carregando backups do servidor...
            </div>
          ) : serverBackups.length === 0 ? (
            <div className="p-6 text-center text-xs bdt-text-muted">
              Nenhum backup do servidor registrado ainda. O primeiro é gerado cerca de 1 minuto
              após o servidor subir, ou agora pelo botão acima.
            </div>
          ) : (
            <div className="divide-y bdt-border">
              {serverBackups.map((item) => {
                const isBusy = busyServerId === item.id;
                const nearRestoreLimit = item.sizeBytes > 60 * 1024 * 1024 * 0.8;
                return (
                  <div
                    key={item.id}
                    className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono font-semibold tabular-nums">
                        {new Date(item.createdAt).toLocaleString('pt-BR')}
                      </div>
                      <div className="bdt-text-muted font-mono tabular-nums">
                        {formatBackupSize(item.sizeBytes)} · criptografado (AES-256-GCM)
                        {nearRestoreLimit && (
                          <span className="text-amber-700 dark:text-amber-300 font-sans font-semibold">
                            {' '}
                            · próximo do limite de restauração (60 MB)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handlePrepareServerRestore(item)}
                        className="bdt-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDownloadServerBackup(item)}
                        className="bdt-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Baixar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
