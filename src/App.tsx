import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Route,
  Settings,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DailyTripsDashboardView } from './components/DailyTripsDashboardView';
import { InspectionChecklistView } from './components/InspectionChecklistView';
import { TripLogView, type TripLogHandle } from './components/TripLogView';
import { BulletinHistoryView } from './components/BulletinHistoryView';
import { UserManagementView } from './components/UserManagementView';
import { SettingsView } from './components/SettingsView';
import { BdtReportModal } from './components/BdtReportModal';
import { AdminReportModal } from './components/AdminReportModal';
import { useBulletins, useBulletinTrips } from './hooks/useBulletins';
import {
  authFetch,
  clearAccessToken,
  formatRoleLabel,
  loginWithCredentials,
  registerWithCredentials,
  type AuthUser,
} from './lib/authClient';
import { useAppTheme } from './lib/theme';
import {
  runAutoCloudBackupIfDue,
  subscribeFirebaseAdminAuth,
} from './lib/firebaseBackup';
import type {
  AdminReportFilters,
  AdminReportResponse,
  BulletinTrip,
  TrafficBulletin,
} from './types';

type ActiveTab =
  | 'dashboard'
  | 'inspecao'
  | 'deslocamentos'
  | 'historico'
  | 'contas'
  | 'configuracoes';

function AppShell() {
  const {
    themeId,
    isDarkMode,
    themes,
    selectTheme,
    toggleDarkLightMode,
  } = useAppTheme();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('resetToken')
        ? 'reset'
        : 'login'
  );
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('resetToken') || ''
      : ''
  );
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('inspecao');

  const isAuthenticated = Boolean(user);
  const mustChangePassword = Boolean(user?.mustChangePassword);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/bootstrap-status')
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data) => {
        if (!cancelled) setRegistrationOpen(Boolean(data?.registrationOpen));
      })
      .catch(() => {
        if (!cancelled) setRegistrationOpen(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const {
    bulletins,
    loadingBulletins,
    bulletinsError,
    refreshBulletins,
    createBulletin,
    saveBulletinDraft,
    finalizeBulletin,
    deleteBulletin,
    buildNewLocalBulletin,
  } = useBulletins(
    isAuthenticated && !mustChangePassword,
    user?.uid,
    user?.name || user?.email
  );

  const [activeBulletin, setActiveBulletin] = useState<TrafficBulletin>(() =>
    buildNewLocalBulletin()
  );
  const [localTrips, setLocalTrips] = useState<BulletinTrip[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [reportState, setReportState] = useState<{
    bulletin: TrafficBulletin;
    trips: BulletinTrip[];
  } | null>(null);
  const [openingReportId, setOpeningReportId] = useState<string | null>(null);
  const [adminReport, setAdminReport] = useState<AdminReportResponse | null>(null);
  const [loadingAdminReport, setLoadingAdminReport] = useState(false);
  const [adminReportError, setAdminReportError] = useState<string | null>(null);
  const [isEditingFinalized, setIsEditingFinalized] = useState(false);
  const [autoBackupNotice, setAutoBackupNotice] = useState<string | null>(null);
  const [backupWarnings, setBackupWarnings] = useState<string[]>([]);

  const tripLogRef = useRef<TripLogHandle | null>(null);
  const [tripFormDirty, setTripFormDirty] = useState(false);
  const [pendingLeaveModal, setPendingLeaveModal] = useState<{
    reason: 'editing_trip' | 'unsaved_trip_inputs' | 'unsaved_draft_bulletin';
    label: string;
    isEditModified: boolean;
    localTripCount: number;
    leavingBulletinWorkflow: boolean;
    proceed: () => Promise<void> | void;
  } | null>(null);
  const [leaveModalSaving, setLeaveModalSaving] = useState(false);
  const [leaveModalError, setLeaveModalError] = useState<string | null>(null);

  const isSavedBulletin = activeBulletin.id !== 'local_draft';
  const {
    trips: savedTrips,
    addSavedTrip,
    updateSavedTrip,
    deleteSavedTrip,
  } = useBulletinTrips(
    isSavedBulletin ? activeBulletin.id : undefined,
    isAuthenticated && !mustChangePassword
  );

  const activeTrips = isSavedBulletin ? savedTrips : localTrips;

  const navItems: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', shortLabel: 'Painel', icon: LayoutDashboard },
    { id: 'inspecao', label: 'Inspeção', shortLabel: 'Inspeção', icon: ClipboardCheck },
    { id: 'deslocamentos', label: 'Deslocamentos', shortLabel: 'Viagens', icon: Route },
    { id: 'historico', label: 'Histórico BDT', shortLabel: 'Histórico', icon: History },
    ...(user?.role === 'admin'
      ? [{ id: 'contas' as const, label: 'Contas e Acessos', shortLabel: 'Contas', icon: Users }]
      : []),
    { id: 'configuracoes', label: 'Configurações', shortLabel: 'Tema', icon: Settings },
  ];

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const authenticatedUser =
        authMode === 'login'
          ? await loginWithCredentials(emailInput.trim(), passwordInput)
          : await registerWithCredentials(nameInput.trim(), emailInput.trim(), passwordInput);
      setUser(authenticatedUser);
      setPasswordInput('');
      setActiveTab('inspecao');
      setActiveBulletin((prev) => ({
        ...prev,
        ownerId: authenticatedUser.uid,
        driverName: authenticatedUser.name || authenticatedUser.email,
      }));
    } catch (err: any) {
      setAuthError(err?.message || 'Falha na autenticação.');
    } finally {
      setAuthBusy(false);
    }
  };

  const clearResetTokenFromUrl = () => {
    setResetToken('');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('resetToken');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const backToLogin = (notice?: string) => {
    clearResetTokenFromUrl();
    setAuthMode('login');
    setAuthError(null);
    setAuthNotice(notice || null);
    setPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const resp = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const data = await resp.json().catch(() => ({}));
      setAuthNotice(
        data?.message ||
          'Se a conta existir, sua solicitação foi registrada. Aguarde o administrador ou verifique seu e-mail de recuperação.'
      );
    } catch {
      setAuthNotice(
        'Se a conta existir, sua solicitação foi registrada. Aguarde o administrador ou verifique seu e-mail de recuperação.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    if (newPasswordInput.length < 10 || newPasswordInput.length > 128) {
      setAuthError('A nova senha deve ter entre 10 e 128 caracteres.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setAuthError('A confirmação não confere com a nova senha.');
      return;
    }
    setAuthBusy(true);
    try {
      const resp = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, password: newPasswordInput }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível redefinir a senha.');
      }
      backToLogin('Senha redefinida com sucesso. Faça login com a nova senha.');
    } catch (err: any) {
      setAuthError(err?.message || 'Não foi possível redefinir a senha.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForcedPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (newPasswordInput.length < 10 || newPasswordInput.length > 128) {
      setAuthError('A nova senha deve ter entre 10 e 128 caracteres.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setAuthError('A confirmação não confere com a nova senha.');
      return;
    }
    setAuthBusy(true);
    try {
      const resp = await authFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currentPasswordInput,
          newPassword: newPasswordInput,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível trocar a senha.');
      }
      if (data?.user) {
        setUser(data.user as AuthUser);
      } else {
        setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
      }
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setAuthNotice(null);
    } catch (err: any) {
      setAuthError(err?.message || 'Não foi possível trocar a senha.');
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    if (!user || user.role !== 'admin') {
      setAutoBackupNotice(null);
      setBackupWarnings([]);
      return;
    }

    let cancelled = false;
    let checkedSessionUid: string | null = null;
    const STALE_MS = 48 * 60 * 60 * 1000;

    const addWarning = (warning: string) => {
      if (cancelled) return;
      setBackupWarnings((prev) => (prev.includes(warning) ? prev : [...prev, warning]));
    };

    // Backup do servidor: avisa se o mais recente tiver mais de 48h (ou não
    // existir), mesmo que o backup em nuvem do navegador esteja em dia.
    void authFetch('/api/admin/backup/server')
      .then(async (resp) => {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data?.error || 'Não foi possível verificar os backups do servidor.');
        }
        const latest = Array.isArray(data?.backups) ? data.backups[0] : null;
        const latestMs = latest ? Date.parse(latest.createdAt) : NaN;
        if (!latest || !Number.isFinite(latestMs)) {
          addWarning(
            'Ainda não há backup automático do servidor registrado. Ele é gerado diariamente pelo servidor; se persistir, verifique a tela de Backup.'
          );
        } else if (Date.now() - latestMs > STALE_MS) {
          addWarning(
            `O backup automático do servidor está atrasado: o mais recente é de ${new Date(
              latestMs
            ).toLocaleString('pt-BR')}. Verifique a tela de Backup.`
          );
        }
      })
      .catch((err) => {
        addWarning(
          `Não foi possível verificar o backup automático do servidor: ${
            err instanceof Error ? err.message : 'erro desconhecido'
          }`
        );
      });

    const unsubscribe = subscribeFirebaseAdminAuth((fbSession) => {
      if (cancelled || !fbSession) return;
      if (checkedSessionUid === fbSession.uid) return;
      checkedSessionUid = fbSession.uid;

      void runAutoCloudBackupIfDue(user)
        .then((res) => {
          if (cancelled) return;
          if (res.created && res.record) {
            setAutoBackupNotice(
              `Backup automático diário criado na nuvem às ${new Date(
                res.record.createdAtMs
              ).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`
            );
          } else if (
            res.latestAutoCreatedAtMs === null ||
            Date.now() - res.latestAutoCreatedAtMs > STALE_MS
          ) {
            addWarning(
              res.latestAutoCreatedAtMs === null
                ? 'Não há backup automático em nuvem (Firebase) registrado.'
                : `O backup automático em nuvem (Firebase) está atrasado: o mais recente é de ${new Date(
                    res.latestAutoCreatedAtMs
                  ).toLocaleString('pt-BR')}.`
            );
          }
        })
        .catch((err) => {
          // Falha do backup automático nunca mais é silenciosa.
          addWarning(
            `O backup automático em nuvem (Firebase) falhou: ${
              err instanceof Error ? err.message : 'erro desconhecido'
            }`
          );
        });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user]);

  const handleDataRestored = useCallback(async () => {
    await refreshBulletins();
    let refreshedUserName = user?.name || user?.email || '';
    try {
      const meResp = await authFetch('/api/auth/me');
      if (meResp.ok) {
        const meData = await meResp.json().catch(() => null);
        if (meData?.user) {
          setUser(meData.user as AuthUser);
          refreshedUserName = meData.user.name || meData.user.email || refreshedUserName;
        }
      }
    } catch {
      // Keep active user session if /api/auth/me fails transiently
    }
    setLocalTrips([]);
    setIsEditingFinalized(false);
    setSaveFeedback(null);
    setReportState(null);
    setAdminReport(null);
    setActiveBulletin(buildNewLocalBulletin(refreshedUserName));
  }, [refreshBulletins, user, buildNewLocalBulletin]);

  const handleSignOut = () => {
    clearAccessToken();
    setUser(null);
    setActiveBulletin(buildNewLocalBulletin());
    setLocalTrips([]);
    setSaveFeedback(null);
    setReportState(null);
    setAdminReport(null);
    setAdminReportError(null);
    setAutoBackupNotice(null);
    setBackupWarnings([]);
    setIsEditingFinalized(false);
    setAuthError(null);
    setAuthNotice(null);
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setActiveTab('inspecao');
  };

  const handleSaveBulletin = async () => {
    setSaving(true);
    setSaveFeedback(null);
    try {
      if (activeBulletin.id === 'local_draft') {
        const created = await createBulletin(activeBulletin, localTrips);
        setLocalTrips([]);
        setActiveBulletin(created);
        setSaveFeedback('Boletim salvo no banco de dados PostgreSQL.');
      } else {
        const wasFinalized = activeBulletin.status === 'finalizado';
        const updated = await saveBulletinDraft(activeBulletin);
        setActiveBulletin(updated);
        if (wasFinalized) {
          setIsEditingFinalized(false);
          setSaveFeedback(
            `Alterações no BDT finalizado salvas e registradas para ${user?.name || user?.email}.`
          );
        } else {
          setSaveFeedback('Alterações do boletim salvas no PostgreSQL.');
        }
      }
    } catch (err: any) {
      setSaveFeedback(err?.message || 'Erro ao salvar boletim.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalizeBulletin = async () => {
    setSaving(true);
    setSaveFeedback(null);
    try {
      let target = activeBulletin;
      if (target.id === 'local_draft') {
        target = await createBulletin(target, localTrips);
        setLocalTrips([]);
      }
      const finalized = await finalizeBulletin(target);
      setActiveBulletin(finalized);
      setIsEditingFinalized(false);
      setSaveFeedback('Boletim finalizado e bloqueado para auditoria.');
    } catch (err: any) {
      setSaveFeedback(err?.message || 'Erro ao finalizar boletim.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTrip = async (
    tripData: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'>
  ): Promise<BulletinTrip | void> => {
    if (isSavedBulletin) {
      return await addSavedTrip(tripData);
    }
    const createdLocal: BulletinTrip = {
      ...tripData,
      id: `local_trip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: user?.uid || 'local',
      bulletinId: 'local_draft',
    };
    setLocalTrips((prev) => [...prev, createdLocal]);
    return createdLocal;
  };

  const handleUpdateTrip = async (trip: BulletinTrip): Promise<BulletinTrip | void> => {
    if (isSavedBulletin) {
      return await updateSavedTrip(trip);
    }
    setLocalTrips((prev) => prev.map((t) => (t.id === trip.id ? trip : t)));
    return trip;
  };

  const handleDeleteTrip = async (tripId: string) => {
    if (isSavedBulletin) {
      await deleteSavedTrip(tripId);
    } else {
      setLocalTrips((prev) => prev.filter((t) => t.id !== tripId));
    }
  };

  useEffect(() => {
    if (activeTab !== 'deslocamentos') {
      setTripFormDirty(false);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!user) return;
    const hasPendingWork =
      (activeTab === 'deslocamentos' && tripFormDirty) ||
      (!isSavedBulletin && localTrips.length > 0);
    if (!hasPendingWork) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [user, activeTab, tripFormDirty, isSavedBulletin, localTrips.length]);

  const runWithUnsavedTripGuard = useCallback(
    (proceed: () => Promise<void> | void, options?: { leavingBulletinWorkflow?: boolean }) => {
      const leavingWorkflow = options?.leavingBulletinWorkflow ?? false;

      if (activeTab === 'deslocamentos' && tripLogRef.current) {
        const guard = tripLogRef.current.getGuardState();
        if (guard.isEditing) {
          setLeaveModalError(null);
          setPendingLeaveModal({
            reason: 'editing_trip',
            label: guard.activeLabel,
            isEditModified: guard.isEditModified,
            localTripCount: localTrips.length,
            leavingBulletinWorkflow: leavingWorkflow,
            proceed,
          });
          return;
        }
        if (guard.hasUnsavedInputs) {
          setLeaveModalError(null);
          setPendingLeaveModal({
            reason: 'unsaved_trip_inputs',
            label: guard.activeLabel,
            isEditModified: false,
            localTripCount: localTrips.length,
            leavingBulletinWorkflow: leavingWorkflow,
            proceed,
          });
          return;
        }
      }

      if (leavingWorkflow && !isSavedBulletin && localTrips.length > 0) {
        setLeaveModalError(null);
        setPendingLeaveModal({
          reason: 'unsaved_draft_bulletin',
          label: activeBulletin.bulletinNumber,
          isEditModified: false,
          localTripCount: localTrips.length,
          leavingBulletinWorkflow: true,
          proceed,
        });
        return;
      }

      void proceed();
    },
    [activeTab, isSavedBulletin, localTrips.length, activeBulletin.bulletinNumber]
  );

  const navigateToTab = useCallback(
    (nextTab: ActiveTab) => {
      if (nextTab === activeTab) return;
      const leavingWorkflow = nextTab !== 'inspecao' && nextTab !== 'deslocamentos';
      runWithUnsavedTripGuard(() => setActiveTab(nextTab), {
        leavingBulletinWorkflow: leavingWorkflow,
      });
    },
    [activeTab, runWithUnsavedTripGuard]
  );

  const handleConfirmLeaveWithSave = async () => {
    if (!pendingLeaveModal) return;
    setLeaveModalSaving(true);
    setLeaveModalError(null);

    try {
      let nextTripsSnapshot = localTrips;

      if (
        pendingLeaveModal.reason === 'editing_trip' ||
        pendingLeaveModal.reason === 'unsaved_trip_inputs'
      ) {
        const result = await tripLogRef.current?.savePendingTrip();
        if (!result?.saved) {
          setLeaveModalError(
            'Não foi possível salvar o deslocamento atual. Verifique se o campo Cliente foi preenchido.'
          );
          return;
        }
        if (!isSavedBulletin && result.createdOrUpdatedTrip) {
          if (pendingLeaveModal.reason === 'editing_trip') {
            nextTripsSnapshot = localTrips.map((t) =>
              t.id === result.createdOrUpdatedTrip!.id ? result.createdOrUpdatedTrip! : t
            );
          } else {
            nextTripsSnapshot = [...localTrips, result.createdOrUpdatedTrip];
          }
        }
      }

      if (
        !isSavedBulletin &&
        (pendingLeaveModal.leavingBulletinWorkflow ||
          pendingLeaveModal.reason === 'unsaved_draft_bulletin')
      ) {
        const created = await createBulletin(activeBulletin, nextTripsSnapshot);
        setLocalTrips([]);
        setActiveBulletin(created);
      }

      const proceedFn = pendingLeaveModal.proceed;
      setPendingLeaveModal(null);
      await proceedFn();
    } catch (err: any) {
      setLeaveModalError(err?.message || 'Erro ao salvar o deslocamento antes de sair.');
    } finally {
      setLeaveModalSaving(false);
    }
  };

  const handleDiscardAndLeave = async () => {
    if (!pendingLeaveModal) return;
    tripLogRef.current?.discardPendingTrip();
    const proceedFn = pendingLeaveModal.proceed;
    setPendingLeaveModal(null);
    setLeaveModalError(null);
    await proceedFn();
  };

  const handleCreateNewBulletin = () => {
    runWithUnsavedTripGuard(
      () => {
        setActiveBulletin(buildNewLocalBulletin(user?.name || user?.email));
        setLocalTrips([]);
        setSaveFeedback(null);
        setIsEditingFinalized(false);
        setActiveTab('inspecao');
      },
      { leavingBulletinWorkflow: true }
    );
  };

  const handleOpenBulletinById = useCallback(
    async (bulletinId: string) => {
      runWithUnsavedTripGuard(
        async () => {
          const existing = bulletins.find((b) => b.id === bulletinId);
          if (existing) {
            setActiveBulletin(existing);
            setSaveFeedback(null);
            setIsEditingFinalized(false);
            setActiveTab('deslocamentos');
            return;
          }
          const resp = await authFetch(`/api/bulletins/${encodeURIComponent(bulletinId)}`);
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && data?.bulletin) {
            setActiveBulletin(data.bulletin as TrafficBulletin);
            setSaveFeedback(null);
            setIsEditingFinalized(false);
            setActiveTab('deslocamentos');
          }
        },
        { leavingBulletinWorkflow: true }
      );
    },
    [bulletins, runWithUnsavedTripGuard]
  );

  const handleOpenCurrentReport = () => {
    setReportState({
      bulletin: activeBulletin,
      trips: activeTrips,
    });
  };

  const handleOpenHistoryReport = async (item: TrafficBulletin) => {
    if (item.id === activeBulletin.id) {
      setReportState({ bulletin: activeBulletin, trips: activeTrips });
      return;
    }
    setOpeningReportId(item.id);
    try {
      const resp = await authFetch(`/api/bulletins/${encodeURIComponent(item.id)}/trips`);
      const data = await resp.json().catch(() => ({}));
      const itemTrips: BulletinTrip[] = resp.ok && Array.isArray(data?.trips) ? data.trips : [];
      setReportState({ bulletin: item, trips: itemTrips });
    } finally {
      setOpeningReportId(null);
    }
  };

  const handleOpenAdminReport = async (filters: AdminReportFilters) => {
    setLoadingAdminReport(true);
    setAdminReportError(null);
    try {
      const params = new URLSearchParams();
      if (filters.plate) params.set('plate', filters.plate);
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.driverName) params.set('driverName', filters.driverName);
      if (filters.status && filters.status !== 'all') params.set('status', filters.status);

      const resp = await authFetch(`/api/admin/bulletins/report?${params.toString()}`);
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível gerar a pré-visualização do relatório.');
      }
      setAdminReport(data as AdminReportResponse);
    } catch (err: any) {
      setAdminReportError(err?.message || 'Erro ao gerar relatório filtrado.');
    } finally {
      setLoadingAdminReport(false);
    }
  };

  return (
    <>
      <div
        className={`min-h-screen flex flex-col ${
          reportState || adminReport ? 'no-print' : ''
        }`}
      >
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="bdt-header-bar border-b no-print">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
            <button
              type="button"
              onClick={() => navigateToTab('inspecao')}
              className="whitespace-nowrap shrink-0 truncate min-h-[44px] inline-flex items-center gap-2.5"
              aria-label="Boletim Diário de Tráfego — início"
            >
              <span className="bdt-logo-badge inline-flex items-center justify-center w-9 h-9 text-[13px] shrink-0">
                BDT
              </span>
              <span className="text-left leading-tight">
                <span className="block text-base sm:text-lg font-bold tracking-tight">
                  Boletim Diário de Tráfego
                </span>
                <span className="hidden sm:block text-[11px] font-medium bdt-text-muted">
                  IATR Gestão em Frotas
                </span>
              </span>
            </button>

            {user && (
              <nav className="hidden lg:flex items-center gap-1 xl:gap-2 text-sm font-medium">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToTab(item.id)}
                      className={`bdt-nav-pill whitespace-nowrap shrink-0 ${
                        isActive ? 'bdt-nav-pill-active' : ''
                      }`}
                      style={{
                        color: isActive ? 'var(--accent-soft-text)' : 'var(--text-secondary)',
                        fontWeight: isActive ? 700 : 500,
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleDarkLightMode}
                aria-label={
                  isDarkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'
                }
                title={isDarkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
                className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-w-[44px]"
              >
                {isDarkMode ? (
                  <>
                    <Sun className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Modo Claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Modo Escuro</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {!user ? (
          <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex items-center justify-center">
            <div className="max-w-lg w-full bdt-panel rounded-3xl p-5 sm:p-8 space-y-6 overflow-hidden">
              <figure className="relative -mx-5 -mt-5 sm:-mx-8 sm:-mt-8 mb-1 h-44 sm:h-52 overflow-hidden">
                <img
                  src="/images/login-frota.webp"
                  alt="Frota de veículos em pátio ao amanhecer, com o Rio de Janeiro ao fundo"
                  className="absolute inset-0 h-full w-full object-cover"
                  loading="eager"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#071426]/90 via-[#071426]/25 to-transparent" />
                <figcaption className="absolute bottom-3 left-5 right-5 text-white">
                  <span className="block text-sm font-bold tracking-tight">Sua frota, sob controle.</span>
                  <span className="block text-xs text-cyan-100/85">Boletins, inspeções e deslocamentos em um só lugar.</span>
                </figcaption>
              </figure>
              <div>
                <div className="flex items-center gap-3">
                  <span className="bdt-logo-badge inline-flex items-center justify-center w-11 h-11 text-sm shrink-0">
                    BDT
                  </span>
                  <div className="text-xs font-semibold uppercase tracking-widest bdt-text-muted">
                    IATR Gestão em Frotas
                  </div>
                </div>
                <h1 className="mt-4 text-2xl font-bold tracking-tight">
                  {authMode === 'forgot'
                    ? 'Esqueci minha senha'
                    : authMode === 'reset'
                    ? 'Criar nova senha'
                    : 'Acesso ao Sistema BDT'}
                </h1>
                <p className="mt-1.5 text-sm bdt-text-secondary">
                  {authMode === 'forgot'
                    ? 'Informe seu e-mail ou usuário. Administradores com e-mail de recuperação recebem um link; os demais usuários aguardam a aprovação do administrador.'
                    : authMode === 'reset'
                    ? 'Defina uma nova senha para concluir a recuperação da sua conta.'
                    : 'Entre com suas credenciais para acessar o sistema conforme seu nível de permissão.'}
                </p>
              </div>

              {(authMode === 'login' || authMode === 'register') && (
              <div className="grid grid-cols-2 gap-1 p-1 bdt-panel-subtle rounded-md text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className="py-2 min-h-[44px] sm:min-h-[36px] rounded transition-colors font-semibold"
                  style={
                    authMode === 'login'
                      ? {
                          backgroundColor: 'var(--surface-panel)',
                          color: 'var(--text-primary)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  Entrar
                </button>
                {registrationOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                  }}
                  className="py-2 min-h-[44px] sm:min-h-[36px] rounded transition-colors font-semibold"
                  style={
                    authMode === 'register'
                      ? {
                          backgroundColor: 'var(--surface-panel)',
                          color: 'var(--text-primary)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  Criar Conta
                </button>
                )}
              </div>
              )}
              {!registrationOpen && (authMode === 'login' || authMode === 'register') && (
                <p className="mt-3 text-xs bdt-text-muted">
                  Cadastro público fechado. Peça a um administrador para criar sua conta.
                </p>
              )}

              {authNotice && (
                <div className="bdt-panel-subtle p-3 rounded-md text-xs">{authNotice}</div>
              )}

              {authError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
                  {authError}
                </div>
              )}

              {authMode === 'forgot' ? (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium bdt-text-secondary mb-1">
                      E-mail ou Usuário
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="Ex: motorista.01 ou nome@empresa.com.br"
                      className="w-full px-3 py-2 bdt-input rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors"
                  >
                    <span>{authBusy ? 'Enviando...' : 'Solicitar recuperação'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backToLogin()}
                    className="w-full text-xs font-medium bdt-text-secondary hover:opacity-80 min-h-[44px]"
                  >
                    Voltar para o login
                  </button>
                </form>
              ) : authMode === 'reset' ? (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium bdt-text-secondary mb-1">
                      Nova senha
                    </label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="Mínimo 10 caracteres"
                      className="w-full px-3 py-2 bdt-input rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium bdt-text-secondary mb-1">
                      Confirmar nova senha
                    </label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      maxLength={128}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="Repita a nova senha"
                      className="w-full px-3 py-2 bdt-input rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors"
                  >
                    <span>{authBusy ? 'Salvando...' : 'Redefinir senha'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backToLogin()}
                    className="w-full text-xs font-medium bdt-text-secondary hover:opacity-80 min-h-[44px]"
                  >
                    Voltar para o login
                  </button>
                </form>
              ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium bdt-text-secondary mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Ex: Carlos Silva"
                      className="w-full px-3 py-2 bdt-input rounded-md"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium bdt-text-secondary mb-1">
                    E-mail ou Usuário
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Ex: motorista.01 ou nome@empresa.com.br"
                    className="w-full px-3 py-2 bdt-input rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium bdt-text-secondary mb-1">
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={authMode === 'register' ? 10 : 1}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder={authMode === 'register' ? 'Mínimo 10 caracteres' : 'Sua senha'}
                    className="w-full px-3 py-2 bdt-input rounded-md"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors"
                >
                  {authMode === 'login' ? (
                    <LogIn className="w-4 h-4" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>
                    {authBusy
                      ? 'Processando...'
                      : authMode === 'login'
                      ? 'Entrar no Sistema'
                      : 'Criar Conta e Entrar'}
                  </span>
                </button>

                {authMode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('forgot');
                      setAuthError(null);
                      setAuthNotice(null);
                      setPasswordInput('');
                    }}
                    className="w-full text-xs font-medium bdt-text-secondary hover:opacity-80 min-h-[44px]"
                  >
                    Esqueci minha senha
                  </button>
                )}
              </form>
              )}
            </div>
          </main>
        ) : (
          <>
            {/* Secondary Workspace Toolbar */}
            <div className="bdt-panel-subtle border-x-0 border-t-0 border-b no-print">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs bdt-text-secondary">
                <div className="flex flex-wrap items-center gap-2">
                  <span>IATR Gestão em Frotas</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono break-all sm:break-normal">
                    BDT Ativo: {activeBulletin.bulletinNumber}
                    {activeBulletin.plate ? ` (${activeBulletin.plate})` : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 bdt-text-muted">
                  <span className="hidden sm:inline">
                    {isSavedBulletin
                      ? 'Salvo no banco de dados PostgreSQL'
                      : 'Novo boletim em preenchimento'}
                  </span>
                  <span className="hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-medium truncate max-w-[220px] sm:max-w-none" style={{ color: 'var(--text-primary)' }}>
                    {user.name || user.email} ({formatRoleLabel(user.role)})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      runWithUnsavedTripGuard(handleSignOut, {
                        leavingBulletinWorkflow: true,
                      })
                    }
                    className="inline-flex items-center gap-1 font-medium min-h-[44px] sm:min-h-0 px-2 sm:px-0 bdt-text-secondary hover:opacity-80"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>
            </div>

            {backupWarnings.length > 0 && (
              <div className="no-print border-b border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60">
                <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2.5 space-y-1">
                  {backupWarnings.map((warning) => (
                    <div
                      key={warning}
                      className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{warning}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Main Content */}
            {mustChangePassword ? (
              <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex items-center justify-center">
                <div className="max-w-md w-full bdt-panel rounded-3xl p-6 sm:p-8 space-y-6">
                  <div>
                    <div className="text-xs font-medium bdt-text-muted">IATR Gestão em Frotas</div>
                    <h1 className="mt-1 text-xl font-bold tracking-tight">
                      Troca de senha obrigatória
                    </h1>
                    <p className="mt-1.5 text-sm bdt-text-secondary">
                      Você entrou com uma senha temporária. Defina uma nova senha para
                      liberar o acesso ao sistema.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleForcedPasswordChange} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium bdt-text-secondary mb-1">
                        Senha temporária (atual)
                      </label>
                      <input
                        type="password"
                        required
                        value={currentPasswordInput}
                        onChange={(e) => setCurrentPasswordInput(e.target.value)}
                        placeholder="Senha temporária recebida"
                        className="w-full px-3 py-2 bdt-input rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium bdt-text-secondary mb-1">
                        Nova senha
                      </label>
                      <input
                        type="password"
                        required
                        minLength={10}
                        maxLength={128}
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="Mínimo 10 caracteres"
                        className="w-full px-3 py-2 bdt-input rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium bdt-text-secondary mb-1">
                        Confirmar nova senha
                      </label>
                      <input
                        type="password"
                        required
                        minLength={10}
                        maxLength={128}
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="w-full px-3 py-2 bdt-input rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full bdt-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors"
                    >
                      <span>{authBusy ? 'Salvando...' : 'Trocar senha e entrar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full text-xs font-medium bdt-text-secondary hover:opacity-80 min-h-[44px]"
                    >
                      Sair
                    </button>
                  </form>
                </div>
              </main>
            ) : (
            <>
            <main className="flex-1 max-w-[1280px] w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 lg:pb-8">
              {bulletinsError && (
                <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200 no-print">
                  {bulletinsError}
                </div>
              )}

              {activeTab === 'dashboard' && (
                <DailyTripsDashboardView
                  userRole={user.role}
                  onOpenBulletinById={handleOpenBulletinById}
                  onGoToTripsTab={() => setActiveTab('deslocamentos')}
                />
              )}

              {activeTab === 'inspecao' && (
                <InspectionChecklistView
                  bulletin={activeBulletin}
                  userRole={user.role}
                  saving={saving}
                  saveFeedback={saveFeedback}
                  isSavedBulletin={isSavedBulletin}
                  isEditingFinalized={isEditingFinalized}
                  onToggleEditFinalized={setIsEditingFinalized}
                  onChange={setActiveBulletin}
                  onSave={handleSaveBulletin}
                  onOpenReport={handleOpenCurrentReport}
                />
              )}

              {activeTab === 'deslocamentos' && (
                <TripLogView
                  ref={tripLogRef}
                  bulletin={activeBulletin}
                  userRole={user.role}
                  trips={activeTrips}
                  saving={saving}
                  saveFeedback={saveFeedback}
                  isSavedBulletin={isSavedBulletin}
                  isEditingFinalized={isEditingFinalized}
                  onToggleEditFinalized={setIsEditingFinalized}
                  onChangeBulletin={setActiveBulletin}
                  onSaveBulletin={handleSaveBulletin}
                  onFinalizeBulletin={handleFinalizeBulletin}
                  onCreateNewBulletin={handleCreateNewBulletin}
                  onAddTrip={handleAddTrip}
                  onUpdateTrip={handleUpdateTrip}
                  onDeleteTrip={handleDeleteTrip}
                  onOpenReport={handleOpenCurrentReport}
                  onDirtyChange={setTripFormDirty}
                />
              )}

              {activeTab === 'historico' && (
                <BulletinHistoryView
                  bulletins={bulletins}
                  userRole={user.role}
                  activeBulletinId={activeBulletin.id}
                  loading={loadingBulletins}
                  openingReportId={openingReportId}
                  loadingAdminReport={loadingAdminReport}
                  adminReportError={adminReportError}
                  onSelectBulletin={(selected) => {
                    runWithUnsavedTripGuard(
                      () => {
                        setActiveBulletin(selected);
                        setSaveFeedback(null);
                        setIsEditingFinalized(false);
                        setActiveTab('inspecao');
                      },
                      { leavingBulletinWorkflow: true }
                    );
                  }}
                  onEditFinalizedBulletin={(selected) => {
                    runWithUnsavedTripGuard(
                      () => {
                        setActiveBulletin(selected);
                        setSaveFeedback(null);
                        setIsEditingFinalized(true);
                        setActiveTab('inspecao');
                      },
                      { leavingBulletinWorkflow: true }
                    );
                  }}
                  onOpenReport={handleOpenHistoryReport}
                  onOpenAdminReport={handleOpenAdminReport}
                  onDeleteBulletin={async (id) => {
                    await deleteBulletin(id);
                    if (activeBulletin.id === id) {
                      setIsEditingFinalized(false);
                      setActiveBulletin(buildNewLocalBulletin(user?.name || user?.email));
                    }
                  }}
                />
              )}

              {activeTab === 'contas' && user.role === 'admin' && (
                <UserManagementView currentUserId={user.id} />
              )}

              {activeTab === 'configuracoes' && (
                <SettingsView
                  user={user}
                  themes={themes}
                  activeThemeId={themeId}
                  isDarkMode={isDarkMode}
                  onSelectTheme={selectTheme}
                  onToggleDarkLight={toggleDarkLightMode}
                  onSignOut={() =>
                    runWithUnsavedTripGuard(handleSignOut, {
                      leavingBulletinWorkflow: true,
                    })
                  }
                  onDataRestored={handleDataRestored}
                  autoBackupNotice={autoBackupNotice}
                />
              )}
            </main>

            {/* Mobile Bottom Navigation Bar */}
            <nav
              aria-label="Navegação principal mobile"
              className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bdt-header-bar border-t pb-[env(safe-area-inset-bottom)] no-print"
            >
              <div
                className={`grid h-16 items-center ${
                  navItems.length >= 6
                    ? 'grid-cols-6'
                    : navItems.length === 5
                    ? 'grid-cols-5'
                    : 'grid-cols-4'
                }`}
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToTab(item.id)}
                      className="flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 transition-colors"
                      style={{
                        color: isActive ? 'var(--accent-soft-text)' : 'var(--text-muted)',
                      }}
                    >
                      <span
                        className={`inline-flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                          isActive ? 'bdt-nav-pill-active' : ''
                        }`}
                      >
                        <Icon className="w-5 h-5 shrink-0" />
                      </span>
                      <span className="text-[11px] font-medium leading-none truncate max-w-full">
                        {item.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
            </>
            )}
          </>
        )}

        {/* Clean Institutional Footer */}
        <footer
          className={`bdt-panel border-x-0 border-b-0 py-5 no-print ${
            user ? 'pb-24 lg:pb-5' : ''
          }`}
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs bdt-text-muted text-center sm:text-left">
            <span>Boletim Diário de Tráfego · IATR Gestão em Frotas</span>
            <span>(21) 2272-5000 · contato@iatr.com.br · www.iatr.com.br</span>
          </div>
        </footer>
      </div>

      {reportState && (
        <BdtReportModal
          bulletin={reportState.bulletin}
          trips={reportState.trips}
          onClose={() => setReportState(null)}
        />
      )}

      {adminReport && (
        <AdminReportModal
          report={adminReport}
          onClose={() => setAdminReport(null)}
        />
      )}

      {pendingLeaveModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar salvamento de deslocamento"
        >
          <div className="bdt-panel rounded-lg w-full max-w-lg p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-md bg-amber-500/15 text-amber-500 shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold">
                    {pendingLeaveModal.reason === 'editing_trip'
                      ? 'Deslocamento em modo de edição'
                      : pendingLeaveModal.reason === 'unsaved_trip_inputs'
                      ? 'Deslocamento ainda não salvo'
                      : 'Deslocamentos em rascunho não salvos'}
                  </h2>
                  <p className="text-xs sm:text-sm bdt-text-secondary">
                    {pendingLeaveModal.reason === 'editing_trip' ? (
                      <>
                        O registro{' '}
                        <strong>{pendingLeaveModal.label || 'atual'}</strong> está em modo
                        de edição
                        {pendingLeaveModal.isEditModified
                          ? ' com alterações pendentes'
                          : ''}
                        . Deseja salvar o deslocamento atual antes de mudar de página?
                      </>
                    ) : pendingLeaveModal.reason === 'unsaved_trip_inputs' ? (
                      <>
                        Você iniciou o preenchimento do deslocamento{' '}
                        <strong>{pendingLeaveModal.label || 'atual'}</strong> e ainda não
                        salvou este registro. Deseja salvá-lo antes de mudar de página?
                      </>
                    ) : (
                      <>
                        O boletim <strong>{pendingLeaveModal.label}</strong> possui{' '}
                        <strong>{pendingLeaveModal.localTripCount}</strong> deslocamento(s)
                        que ainda não foram salvos no banco de dados. Deseja salvar antes
                        de sair?
                      </>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={leaveModalSaving}
                onClick={() => {
                  setPendingLeaveModal(null);
                  setLeaveModalError(null);
                }}
                aria-label="Fechar aviso"
                className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] inline-flex items-center justify-center bdt-text-muted hover:opacity-80 rounded shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {leaveModalError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
                {leaveModalError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row-reverse flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t bdt-border">
              <button
                type="button"
                disabled={leaveModalSaving}
                onClick={() => void handleConfirmLeaveWithSave()}
                className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-md disabled:opacity-60 transition-colors"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  {leaveModalSaving
                    ? 'Salvando...'
                    : pendingLeaveModal.reason === 'unsaved_draft_bulletin'
                    ? 'Salvar boletim e sair'
                    : 'Salvar deslocamento e sair'}
                </span>
              </button>

              <button
                type="button"
                disabled={leaveModalSaving}
                onClick={() => void handleDiscardAndLeave()}
                className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md disabled:opacity-60 transition-colors"
              >
                <span>
                  {pendingLeaveModal.reason === 'unsaved_draft_bulletin'
                    ? 'Sair sem salvar no banco'
                    : 'Descartar e mudar de página'}
                </span>
              </button>

              <button
                type="button"
                disabled={leaveModalSaving}
                onClick={() => {
                  setPendingLeaveModal(null);
                  setLeaveModalError(null);
                }}
                className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md disabled:opacity-60 transition-colors sm:mr-auto"
              >
                <span>Continuar editando</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
