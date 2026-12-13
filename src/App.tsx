import React, { useState } from 'react';
import { LogIn, LogOut, UserPlus } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InspectionChecklistView } from './components/InspectionChecklistView';
import { TripLogView } from './components/TripLogView';
import { BulletinHistoryView } from './components/BulletinHistoryView';
import { UserManagementView } from './components/UserManagementView';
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
import type {
  AdminReportFilters,
  AdminReportResponse,
  BulletinTrip,
  TrafficBulletin,
} from './types';

type ActiveTab = 'inspecao' | 'deslocamentos' | 'historico' | 'contas';

function AppShell() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('inspecao');

  const isAuthenticated = Boolean(user);

  const {
    bulletins,
    loadingBulletins,
    bulletinsError,
    createBulletin,
    saveBulletinDraft,
    finalizeBulletin,
    deleteBulletin,
    buildNewLocalBulletin,
  } = useBulletins(isAuthenticated, user?.uid, user?.name || user?.email);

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

  const isSavedBulletin = activeBulletin.id !== 'local_draft';
  const {
    trips: savedTrips,
    addSavedTrip,
    updateSavedTrip,
    deleteSavedTrip,
  } = useBulletinTrips(isSavedBulletin ? activeBulletin.id : undefined, isAuthenticated);

  const activeTrips = isSavedBulletin ? savedTrips : localTrips;

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'inspecao', label: 'Inspeção' },
    { id: 'deslocamentos', label: 'Deslocamentos' },
    { id: 'historico', label: 'Histórico BDT' },
    ...(user?.role === 'admin' ? [{ id: 'contas' as const, label: 'Contas e Acessos' }] : []),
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

  const handleSignOut = () => {
    clearAccessToken();
    setUser(null);
    setActiveBulletin(buildNewLocalBulletin());
    setLocalTrips([]);
    setSaveFeedback(null);
    setReportState(null);
    setAdminReport(null);
    setAdminReportError(null);
    setIsEditingFinalized(false);
    setAuthError(null);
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

  const handleAddTrip = async (tripData: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'>) => {
    if (isSavedBulletin) {
      await addSavedTrip(tripData);
    } else {
      setLocalTrips((prev) => [
        ...prev,
        {
          ...tripData,
          id: `local_trip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: user?.uid || 'local',
          bulletinId: 'local_draft',
        },
      ]);
    }
  };

  const handleUpdateTrip = async (trip: BulletinTrip) => {
    if (isSavedBulletin) {
      await updateSavedTrip(trip);
    } else {
      setLocalTrips((prev) => prev.map((t) => (t.id === trip.id ? trip : t)));
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    if (isSavedBulletin) {
      await deleteSavedTrip(tripId);
    } else {
      setLocalTrips((prev) => prev.filter((t) => t.id !== tripId));
    }
  };

  const handleCreateNewBulletin = () => {
    setActiveBulletin(buildNewLocalBulletin(user?.name || user?.email));
    setLocalTrips([]);
    setSaveFeedback(null);
    setIsEditingFinalized(false);
    setActiveTab('inspecao');
  };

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
        className={`min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col ${
          reportState || adminReport ? 'no-print' : ''
        }`}
      >
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="bg-white border-b border-slate-200 no-print">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('inspecao')}
              className="text-base sm:text-lg font-bold tracking-tight text-[#0B3B66] whitespace-nowrap shrink-0"
            >
              Boletim Diário de Tráfego
            </button>

            {user && (
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                      activeTab === item.id
                        ? 'text-[#0B3B66] border-[#0B3B66] font-semibold'
                        : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            )}

            <div className="shrink-0" />
          </div>

          {user && (
            <div className="md:hidden border-t border-slate-200 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 ${
                    activeTab === item.id
                      ? 'text-[#0B3B66] font-semibold underline underline-offset-4'
                      : 'text-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </header>

        {!user ? (
          <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-12 flex items-center justify-center">
            <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-7 space-y-6">
              <div>
                <div className="text-xs font-medium text-slate-500">IATR Gestão em Frotas</div>
                <h1 className="mt-1 text-xl font-bold text-slate-900 tracking-tight">
                  Acesso ao Sistema BDT
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Entre com suas credenciais ou crie uma conta para acessar o banco de dados conforme seu nível de permissão.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className={`py-1.5 rounded transition-colors ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                  }}
                  className={`py-1.5 rounded transition-colors ${
                    authMode === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Criar Conta
                </button>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  {authError}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Ex: Carlos Silva"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    E-mail ou Usuário
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Ex: motorista.01 ou nome@empresa.com.br"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Senha</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B3B66] rounded-md hover:bg-[#082D4F] disabled:opacity-60 transition-colors"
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
              </form>
            </div>
          </main>
        ) : (
          <>
            {/* Secondary Workspace Toolbar */}
            <div className="bg-slate-50 border-b border-slate-200 no-print">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2">
                  <span>IATR Gestão em Frotas</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">
                    BDT Ativo: {activeBulletin.bulletinNumber}
                    {activeBulletin.plate ? ` (${activeBulletin.plate})` : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-slate-500">
                  <span>
                    {isSavedBulletin
                      ? 'Salvo no banco de dados PostgreSQL'
                      : 'Novo boletim em preenchimento'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700">
                    {user.name || user.email} ({formatRoleLabel(user.role)})
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Main Content */}
            <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8">
              {bulletinsError && (
                <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 no-print">
                  {bulletinsError}
                </div>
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
                    setActiveBulletin(selected);
                    setSaveFeedback(null);
                    setIsEditingFinalized(false);
                    setActiveTab('inspecao');
                  }}
                  onEditFinalizedBulletin={(selected) => {
                    setActiveBulletin(selected);
                    setSaveFeedback(null);
                    setIsEditingFinalized(true);
                    setActiveTab('inspecao');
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
            </main>
          </>
        )}

        {/* Clean Institutional Footer */}
        <footer className="bg-white border-t border-slate-200 py-5 no-print">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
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
