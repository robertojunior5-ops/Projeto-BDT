import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Lock,
  Plus,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { ScreenBanner } from './ScreenBanner';
import { CHECKLIST_SECTIONS, TIRE_COLUMNS, TIRE_ROWS } from '../data/bdtSchema';
import type {
  BulletinTrip,
  TrafficBulletin,
  UserRole,
} from '../types';

export interface TripEditorGuardState {
  isEditing: boolean;
  isEditModified: boolean;
  hasUnsavedInputs: boolean;
  activeLabel: string;
}

export interface TripLogHandle {
  getGuardState: () => TripEditorGuardState;
  savePendingTrip: () => Promise<{ saved: boolean; createdOrUpdatedTrip?: BulletinTrip }>;
  discardPendingTrip: () => void;
}

interface TripLogViewProps {
  bulletin: TrafficBulletin;
  userRole: UserRole;
  trips: BulletinTrip[];
  saving: boolean;
  saveFeedback: string | null;
  isSavedBulletin: boolean;
  isEditingFinalized: boolean;
  onToggleEditFinalized: (editing: boolean) => void;
  onChangeBulletin: (updater: (prev: TrafficBulletin) => TrafficBulletin) => void;
  onSaveBulletin: () => Promise<void>;
  onFinalizeBulletin: () => Promise<void>;
  onCreateNewBulletin: () => void;
  onAddTrip: (
    trip: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'>
  ) => Promise<BulletinTrip | void>;
  onUpdateTrip: (trip: BulletinTrip) => Promise<BulletinTrip | void>;
  onDeleteTrip: (tripId: string) => Promise<void>;
  onOpenReport: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const TripLogView = forwardRef<TripLogHandle, TripLogViewProps>(function TripLogView(
  {
    bulletin,
    userRole,
    trips,
    saving,
    saveFeedback,
    isSavedBulletin,
    isEditingFinalized,
    onToggleEditFinalized,
    onChangeBulletin,
    onSaveBulletin,
    onFinalizeBulletin,
    onCreateNewBulletin,
    onAddTrip,
    onUpdateTrip,
    onDeleteTrip,
    onOpenReport,
    onDirtyChange,
  },
  ref
) {
  const isFinalized = bulletin.status === 'finalizado';
  const canEditFinalized = userRole === 'admin' || userRole === 'gestor';
  const isLocked = isFinalized && !(canEditFinalized && isEditingFinalized);

  // Alerta de inspeção (registrado no boletim): some só após preencher e salvar.
  const totalInspectionItems =
    CHECKLIST_SECTIONS.reduce((acc, section) => acc + section.items.length, 0) +
    TIRE_ROWS.length * TIRE_COLUMNS.length;
  const checkedInspectionItems =
    Object.values(bulletin.checklist).filter((v) => v !== '').length +
    TIRE_ROWS.reduce(
      (acc, row) =>
        acc +
        TIRE_COLUMNS.filter((column) => Boolean(bulletin.tires[`${row.id}_${column.key}`])).length,
      0
    );
  const inspectionCompleteLocally = checkedInspectionItems >= totalInspectionItems;
  const showInspectionAlert = !bulletin.inspectionDone;

  const formSectionRef = useRef<HTMLElement | null>(null);

  const [editingTrip, setEditingTrip] = useState<BulletinTrip | null>(null);
  const [newClient, setNewClient] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newMechanic, setNewMechanic] = useState('');
  const [newDepTime, setNewDepTime] = useState('');
  const [newDepKm, setNewDepKm] = useState<number>(bulletin.currentKm || 0);
  const [newArrTime, setNewArrTime] = useState('');
  const [newArrKm, setNewArrKm] = useState<number>(0);
  const [newService, setNewService] = useState('');
  const [newNextDep, setNewNextDep] = useState('');
  const [tripSubmitting, setTripSubmitting] = useState(false);
  const [tripError, setTripError] = useState<string | null>(null);
  const [tripSuccess, setTripSuccess] = useState<string | null>(null);

  const resetFormToCreateMode = React.useCallback(
    (nextKm?: number) => {
      setEditingTrip(null);
      setNewClient('');
      setNewLocation('');
      setNewMechanic('');
      setNewDepTime('');
      setNewDepKm(nextKm ?? (bulletin.currentKm || 0));
      setNewArrTime('');
      setNewArrKm(0);
      setNewService('');
      setNewNextDep('');
    },
    [bulletin.currentKm]
  );

  // Reset edit mode when switching bulletins
  useEffect(() => {
    setEditingTrip(null);
    setNewClient('');
    setNewLocation('');
    setNewMechanic('');
    setNewDepTime('');
    setNewDepKm(bulletin.currentKm || 0);
    setNewArrTime('');
    setNewArrKm(0);
    setNewService('');
    setNewNextDep('');
    setTripError(null);
    setTripSuccess(null);
  }, [bulletin.id]);

  // Keep default departure KM synced only when creating a new row (never overwrite while editing)
  useEffect(() => {
    if (!editingTrip && !newClient && !newLocation && !newMechanic && !newService) {
      setNewDepKm(bulletin.currentKm || 0);
    }
  }, [bulletin.currentKm, editingTrip, newClient, newLocation, newMechanic, newService]);

  const isEditModified =
    editingTrip !== null &&
    (newClient.trim() !== editingTrip.destination ||
      newLocation.trim() !== editingTrip.serviceOrderNumber ||
      newMechanic.trim() !== editingTrip.mechanic ||
      newDepTime !== editingTrip.departureTime ||
      (Number(newDepKm) || 0) !== (Number(editingTrip.departureKm) || 0) ||
      newArrTime !== editingTrip.arrivalTime ||
      (Number(newArrKm) || 0) !== (Number(editingTrip.arrivalKm) || 0) ||
      newService.trim() !== editingTrip.serviceExecuted ||
      newNextDep !== editingTrip.nextDepartureTime);

  const hasUnsavedInputs =
    !isLocked &&
    (newClient.trim().length > 0 ||
      newLocation.trim().length > 0 ||
      newMechanic.trim().length > 0 ||
      newDepTime.trim().length > 0 ||
      newArrTime.trim().length > 0 ||
      newArrKm > 0 ||
      newService.trim().length > 0 ||
      newNextDep.trim().length > 0);

  useEffect(() => {
    onDirtyChange?.(!isLocked && (editingTrip !== null || hasUnsavedInputs));
  }, [isLocked, editingTrip, hasUnsavedInputs, onDirtyChange]);

  const setField = <K extends keyof TrafficBulletin>(key: K, val: TrafficBulletin[K]) => {
    onChangeBulletin((prev) => ({ ...prev, [key]: val }));
  };

  const handleStartEditTrip = (trip: BulletinTrip) => {
    if (isLocked) return;
    setEditingTrip(trip);
    setNewClient(trip.destination || '');
    setNewLocation(trip.serviceOrderNumber || '');
    setNewMechanic(trip.mechanic || '');
    setNewDepTime(trip.departureTime || '');
    setNewDepKm(Number(trip.departureKm) || 0);
    setNewArrTime(trip.arrivalTime || '');
    setNewArrKm(Number(trip.arrivalKm) || 0);
    setNewService(trip.serviceExecuted || '');
    setNewNextDep(trip.nextDepartureTime || '');
    setTripError(null);
    setTripSuccess(null);

    requestAnimationFrame(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handleCancelEditTrip = () => {
    resetFormToCreateMode(bulletin.currentKm || 0);
    setTripError(null);
    setTripSuccess(null);
  };

  const commitCurrentTripForm = React.useCallback(async (): Promise<{
    saved: boolean;
    createdOrUpdatedTrip?: BulletinTrip;
  }> => {
    if (isLocked) {
      return { saved: false };
    }
    if (!newClient.trim()) {
      setTripError('Informe o nome do Cliente antes de salvar o deslocamento.');
      requestAnimationFrame(() => {
        formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      return { saved: false };
    }

    setTripError(null);
    setTripSuccess(null);
    setTripSubmitting(true);

    try {
      if (editingTrip) {
        const payload: BulletinTrip = {
          ...editingTrip,
          destination: newClient.trim(),
          serviceOrderNumber: newLocation.trim(),
          mechanic: newMechanic.trim(),
          departureTime: newDepTime,
          departureKm: Number(newDepKm) || 0,
          arrivalTime: newArrTime,
          arrivalKm: Number(newArrKm) || 0,
          serviceExecuted: newService.trim(),
          nextDepartureTime: newNextDep,
        };
        const updated = (await onUpdateTrip(payload)) ?? payload;
        resetFormToCreateMode(bulletin.currentKm || 0);
        setTripSuccess(
          isSavedBulletin
            ? `Deslocamento "${payload.destination}" atualizado e salvo no banco de dados.`
            : `Deslocamento "${payload.destination}" atualizado neste rascunho. Lembre-se de clicar em "Salvar Dados" para gravar o boletim.`
        );
        return { saved: true, createdOrUpdatedTrip: updated };
      }

      const newPayload: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'> = {
        orderIndex: trips.length + 1,
        destination: newClient.trim(),
        serviceOrderNumber: newLocation.trim(),
        mechanic: newMechanic.trim(),
        departureTime: newDepTime,
        departureKm: Number(newDepKm) || 0,
        arrivalTime: newArrTime,
        arrivalKm: Number(newArrKm) || 0,
        serviceExecuted: newService.trim(),
        nextDepartureTime: newNextDep,
        roadConditionSummary: '',
        roadConditionSeverity: 'desconhecido',
      };
      const created = await onAddTrip(newPayload);
      const nextDefaultKm = Number(newArrKm) || bulletin.currentKm || 0;
      resetFormToCreateMode(nextDefaultKm);
      setTripSuccess(
        isSavedBulletin
          ? `Deslocamento "${newPayload.destination}" salvo no banco de dados.`
          : `Deslocamento "${newPayload.destination}" adicionado ao rascunho atual.`
      );
      return {
        saved: true,
        createdOrUpdatedTrip: created ?? undefined,
      };
    } catch (err: any) {
      setTripError(err?.message || 'Erro ao salvar deslocamento.');
      return { saved: false };
    } finally {
      setTripSubmitting(false);
    }
  }, [
    isLocked,
    newClient,
    editingTrip,
    newLocation,
    newMechanic,
    newDepTime,
    newDepKm,
    newArrTime,
    newArrKm,
    newService,
    newNextDep,
    onUpdateTrip,
    onAddTrip,
    resetFormToCreateMode,
    bulletin.currentKm,
    isSavedBulletin,
    trips.length,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      getGuardState: () => ({
        isEditing: !isLocked && editingTrip !== null,
        isEditModified: !isLocked && isEditModified,
        hasUnsavedInputs: !isLocked && hasUnsavedInputs,
        activeLabel: newClient.trim() || editingTrip?.destination || '',
      }),
      savePendingTrip: commitCurrentTripForm,
      discardPendingTrip: () => {
        resetFormToCreateMode(bulletin.currentKm || 0);
        setTripError(null);
        setTripSuccess(null);
      },
    }),
    [
      isLocked,
      editingTrip,
      isEditModified,
      hasUnsavedInputs,
      newClient,
      commitCurrentTripForm,
      resetFormToCreateMode,
      bulletin.currentKm,
    ]
  );

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitCurrentTripForm();
  };

  const handleDeleteRow = async (tripId: string) => {
    if (editingTrip?.id === tripId) {
      resetFormToCreateMode(bulletin.currentKm || 0);
    }
    await onDeleteTrip(tripId);
  };

  const totalDistanceKm = trips.reduce((sum, t) => {
    if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
      return sum + (t.arrivalKm - t.departureKm);
    }
    return sum;
  }, 0);

  return (
    <div className="space-y-6">
      <ScreenBanner
        image="/images/deslocamentos-frota.webp"
        alt="Veículo da frota em rodovia costeira ao entardecer"
        eyebrow="Deslocamentos"
        title="Registro dos Deslocamentos do Dia"
        subtitle="Rotas, horários e quilometragem de cada viagem."
      />
      {showInspectionAlert && (
        <section
          role="alert"
          className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-4 sm:p-5 shadow-lg no-print"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-500 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                {inspectionCompleteLocally
                  ? 'Inspeção preenchida — salve o boletim para concluir'
                  : 'A inspeção do veículo não foi realizada'}
              </h2>
              <p className="mt-0.5 text-sm bdt-text-secondary">
                {inspectionCompleteLocally
                  ? 'Todos os itens foram marcados. Clique em Salvar Boletim e este alerta some do boletim.'
                  : `Este alerta fica registrado neste boletim até a inspeção ser preenchida e salva. Progresso: ${checkedInspectionItems}/${totalInspectionItems} itens.`}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="trip-inspection-plate" className="block text-xs font-semibold bdt-text-secondary mb-1">
                Placa do veículo
              </label>
              <input
                id="trip-inspection-plate"
                type="text"
                value={bulletin.plate}
                disabled={isLocked}
                onChange={(e) => onChangeBulletin((prev) => ({ ...prev, plate: e.target.value.toUpperCase() }))}
                placeholder="ABC-1D23"
                className="w-full px-3 py-2 font-mono uppercase bdt-input rounded-md"
              />
            </div>
            <div>
              <label htmlFor="trip-inspection-date" className="block text-xs font-semibold bdt-text-secondary mb-1">
                Data da inspeção
              </label>
              <input
                id="trip-inspection-date"
                type="date"
                value={bulletin.date}
                disabled={isLocked}
                onChange={(e) => onChangeBulletin((prev) => ({ ...prev, date: e.target.value }))}
                className="w-full px-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
          </div>
        </section>
      )}

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium bdt-text-muted">
            BDT Nº <span className="font-mono">{bulletin.bulletinNumber}</span> ·{' '}
            {isSavedBulletin ? 'Boletim Salvo' : 'Em Preenchimento'}
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-balance">
            Registro dos Deslocamentos do Dia
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs bdt-text-secondary font-mono tabular-nums">
            <span>Deslocamentos: {trips.length}</span>
            <span aria-hidden="true">·</span>
            <span>Distância Apurada: {totalDistanceKm} km</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCreateNewBulletin}
            className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Novo Boletim</span>
          </button>

          <button
            type="button"
            onClick={onOpenReport}
            className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Imprimir BDT</span>
          </button>

          {isFinalized && canEditFinalized && !isEditingFinalized && (
            <button
              type="button"
              onClick={() => onToggleEditFinalized(true)}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700 transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4 shrink-0" />
              <span>Editar BDT Finalizado</span>
            </button>
          )}

          {isFinalized && canEditFinalized && isEditingFinalized && (
            <button
              type="button"
              onClick={() => onToggleEditFinalized(false)}
              className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Encerrar Edição</span>
            </button>
          )}

          {!isLocked && (
            <>
              <button
                type="button"
                onClick={onSaveBulletin}
                disabled={saving}
                className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>
                  {saving
                    ? 'Salvando...'
                    : isFinalized
                    ? 'Salvar Alterações'
                    : 'Salvar Dados'}
                </span>
              </button>

              {!isFinalized && (
                <button
                  type="button"
                  onClick={onFinalizeBulletin}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Finalizar BDT</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {saveFeedback && (
        <div className="bdt-panel-subtle px-4 py-3 rounded-md text-xs no-print">
          {saveFeedback}
        </div>
      )}

      {/* Top Row: Residence -> Company */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4 pb-2 border-b bdt-border">
          Deslocamento Inicial (Residência → Empresa)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              Endereço Residência
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={bulletin.residenceAddress}
              onChange={(e) => setField('residenceAddress', e.target.value)}
              placeholder="Rua, bairro e município de partida"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Hora Saída</label>
            <input
              type="time"
              disabled={isLocked}
              value={bulletin.residenceDepartureTime}
              onChange={(e) => setField('residenceDepartureTime', e.target.value)}
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">KM Saída</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={bulletin.residenceDepartureKm}
              onChange={(e) => setField('residenceDepartureKm', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              Chegada na Empresa
            </label>
            <input
              type="time"
              disabled={isLocked}
              value={bulletin.companyArrivalTime}
              onChange={(e) => setField('companyArrivalTime', e.target.value)}
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">KM Chegada</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={bulletin.companyArrivalKm}
              onChange={(e) => setField('companyArrivalKm', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
            />
          </div>
        </div>
      </section>

      {/* Add or Edit Trip Form */}
      {!isLocked && (
        <section
          ref={formSectionRef}
          className="bdt-panel rounded-lg p-4 sm:p-5 no-print"
          style={
            editingTrip
              ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent)' }
              : undefined
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2 border-b bdt-border">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">
                {editingTrip ? 'Editar Registro de Deslocamento' : 'Adicionar Novo Deslocamento'}
              </h2>
              {editingTrip && (
                <span
                  className="text-[11px] font-medium px-2 py-0.5 rounded"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-soft-text)',
                  }}
                >
                  Em edição: {editingTrip.destination}
                </span>
              )}
            </div>

            {editingTrip && (
              <button
                type="button"
                onClick={handleCancelEditTrip}
                className="bdt-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Cancelar Edição</span>
              </button>
            )}
          </div>

          {editingTrip && (
            <div className="mb-4 p-2.5 rounded-md bdt-panel-subtle flex items-center gap-2 text-xs bdt-text-secondary">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Modo de edição ativo. Ajuste os campos abaixo e clique em{' '}
                <strong>Salvar Deslocamento</strong> para gravar as alterações.
              </span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Cliente
              </label>
              <input
                type="text"
                required
                value={newClient}
                onChange={(e) => setNewClient(e.target.value)}
                placeholder="Ex: Nome do cliente ou unidade atendida"
                className="w-full px-3 py-2 bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Local
              </label>
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Ex: Bairro, endereço ou unidade"
                className="w-full px-3 py-2 bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Mecânico
              </label>
              <input
                type="text"
                value={newMechanic}
                onChange={(e) => setNewMechanic(e.target.value)}
                placeholder="Ex: Nome do mecânico"
                className="w-full px-3 py-2 bdt-input rounded-md"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">Hora Saída</label>
              <input
                type="time"
                value={newDepTime}
                onChange={(e) => setNewDepTime(e.target.value)}
                className="w-full px-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">KM Partida</label>
              <input
                type="number"
                min={0}
                value={newDepKm}
                onChange={(e) => setNewDepKm(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">Hora Chegada</label>
              <input
                type="time"
                value={newArrTime}
                onChange={(e) => setNewArrTime(e.target.value)}
                className="w-full px-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">KM Chegada</label>
              <input
                type="number"
                min={0}
                value={newArrKm}
                onChange={(e) => setNewArrKm(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
              />
            </div>

            <div className={editingTrip ? 'md:col-span-5' : 'md:col-span-7'}>
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Serviço Executado (Descrição e quantidade)
              </label>
              <input
                type="text"
                value={newService}
                onChange={(e) => setNewService(e.target.value)}
                placeholder="Ex: Vistoria preventiva · 2 un"
                className="w-full px-3 py-2 bdt-input rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium bdt-text-secondary mb-1">
                Hora Saída (Retorno)
              </label>
              <input
                type="time"
                value={newNextDep}
                onChange={(e) => setNewNextDep(e.target.value)}
                className="w-full px-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
            <div
              className={`${
                editingTrip ? 'md:col-span-4 flex flex-col sm:flex-row gap-2' : 'md:col-span-2 flex'
              } items-end`}
            >
              <button
                type="submit"
                disabled={tripSubmitting}
                className="w-full bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {editingTrip ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Plus className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {tripSubmitting
                    ? 'Salvando...'
                    : editingTrip
                    ? 'Salvar Deslocamento'
                    : 'Adicionar'}
                </span>
              </button>

              {editingTrip && (
                <button
                  type="button"
                  onClick={handleCancelEditTrip}
                  className="w-full sm:w-auto bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
                >
                  <span>Cancelar</span>
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {tripError && (
        <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200 no-print">
          {tripError}
        </div>
      )}

      {tripSuccess && (
        <div className="bdt-panel-subtle px-4 py-3 rounded-md text-xs no-print">
          {tripSuccess}
        </div>
      )}

      {/* Trips List: Mobile Stacked Cards + Desktop Table */}
      <section className="bdt-panel rounded-lg overflow-hidden">
        {/* Mobile stacked trip cards */}
        <div className="md:hidden divide-y bdt-border">
          {trips.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs bdt-text-muted">
              Nenhum deslocamento registrado neste boletim. Utilize o formulário acima para registrar a primeira saída.
            </div>
          ) : (
            trips.map((trip) => {
              const isRowEditing = editingTrip?.id === trip.id;
              return (
                <div
                  key={trip.id}
                  className="p-4 space-y-3"
                  style={
                    isRowEditing
                      ? { backgroundColor: 'var(--accent-soft)' }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold break-words">{trip.destination}</span>
                        {isRowEditing && (
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            Editando
                          </span>
                        )}
                      </div>
                      {trip.serviceOrderNumber && (
                        <div className="text-xs bdt-text-muted">
                          Local: {trip.serviceOrderNumber}
                        </div>
                      )}
                      {trip.mechanic && (
                        <div className="text-xs bdt-text-muted">
                          Mecânico: {trip.mechanic}
                        </div>
                      )}
                    </div>
                    {!isLocked && (
                      <div className="flex items-center gap-1.5 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => handleStartEditTrip(trip)}
                          aria-label="Editar deslocamento"
                          title="Editar deslocamento"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center bdt-btn-secondary rounded-md transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRow(trip.id)}
                          aria-label="Remover deslocamento"
                          title="Remover deslocamento"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-md hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bdt-panel-subtle rounded-md p-2.5 font-mono tabular-nums">
                    <div>
                      <span className="block text-[11px] bdt-text-muted font-sans">Partida</span>
                      <span>
                        {trip.departureTime || '—'} · {trip.departureKm} km
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] bdt-text-muted font-sans">Chegada</span>
                      <span>
                        {trip.arrivalTime || '—'} · {trip.arrivalKm} km
                      </span>
                    </div>
                    {trip.nextDepartureTime && (
                      <div className="col-span-2 pt-1 border-t bdt-border">
                        <span className="text-[11px] bdt-text-muted font-sans mr-1.5">Retorno:</span>
                        <span>{trip.nextDepartureTime}</span>
                      </div>
                    )}
                  </div>

                  {trip.serviceExecuted && (
                    <div className="text-xs bdt-text-secondary">
                      <span className="font-semibold">Serviço: </span>
                      {trip.serviceExecuted}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bdt-panel-subtle border-x-0 border-t-0 text-xs font-semibold bdt-text-secondary">
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-3">Local</th>
                <th className="py-3 px-3">Mecânico</th>
                <th className="py-3 px-3 whitespace-nowrap">Saída</th>
                <th className="py-3 px-3 whitespace-nowrap text-right">KM Partida</th>
                <th className="py-3 px-3 whitespace-nowrap">Chegada</th>
                <th className="py-3 px-3 whitespace-nowrap text-right">KM Chegada</th>
                <th className="py-3 px-3">Serviço Executado</th>
                <th className="py-3 px-3 whitespace-nowrap">Hora Saída</th>
                {!isLocked && <th className="py-3 px-3 text-right no-print">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y bdt-border text-xs sm:text-sm">
              {trips.length === 0 ? (
                <tr>
                  <td colSpan={isLocked ? 9 : 10} className="py-10 px-4 text-center bdt-text-muted">
                    Nenhum deslocamento registrado neste boletim. Utilize o formulário acima para registrar a primeira saída.
                  </td>
                </tr>
              ) : (
                trips.map((trip) => {
                  const isRowEditing = editingTrip?.id === trip.id;
                  return (
                    <tr
                      key={trip.id}
                      className="align-top transition-colors"
                      style={
                        isRowEditing
                          ? { backgroundColor: 'var(--accent-soft)' }
                          : undefined
                      }
                    >
                      <td className="py-3 px-4 font-medium min-w-[180px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{trip.destination}</span>
                          {isRowEditing && (
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              Editando
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 bdt-text-secondary min-w-[140px]">
                        {trip.serviceOrderNumber || '—'}
                      </td>
                      <td className="py-3 px-3 bdt-text-secondary whitespace-nowrap">
                        {trip.mechanic || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono bdt-text-secondary tabular-nums whitespace-nowrap">
                        {trip.departureTime || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono bdt-text-secondary tabular-nums text-right whitespace-nowrap">
                        {trip.departureKm}
                      </td>
                      <td className="py-3 px-3 font-mono bdt-text-secondary tabular-nums whitespace-nowrap">
                        {trip.arrivalTime || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono bdt-text-secondary tabular-nums text-right whitespace-nowrap">
                        {trip.arrivalKm}
                      </td>
                      <td className="py-3 px-3 bdt-text-secondary min-w-[160px]">
                        {trip.serviceExecuted || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono bdt-text-secondary tabular-nums whitespace-nowrap">
                        {trip.nextDepartureTime || '—'}
                      </td>
                      {!isLocked && (
                        <td className="py-3 px-3 text-right whitespace-nowrap no-print">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditTrip(trip)}
                              aria-label="Editar deslocamento"
                              title="Editar deslocamento"
                              className="p-1.5 bdt-text-secondary hover:opacity-80 rounded transition-colors"
                              style={
                                isRowEditing
                                  ? { color: 'var(--accent-soft-text)' }
                                  : undefined
                              }
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteRow(trip.id)}
                              aria-label="Remover deslocamento"
                              title="Remover deslocamento"
                              className="p-1.5 bdt-text-muted hover:text-red-700 dark:hover:text-red-400 rounded transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer Sign-offs & Observations */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold bdt-text-secondary mb-1">
                Motorista / Condutor (Assinatura / Matrícula)
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={bulletin.driverSignature}
                onChange={(e) => setField('driverSignature', e.target.value)}
                placeholder="Nome completo ou assinatura digital"
                className="w-full px-3 py-2 bdt-input rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold bdt-text-secondary mb-1">Equipe</label>
            <input
              type="text"
              disabled={isLocked}
              value={bulletin.team}
              onChange={(e) => setField('team', e.target.value)}
              placeholder="Nomes dos integrantes da equipe em campo"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold bdt-text-secondary mb-1">
            Demais Observações
          </label>
          <textarea
            rows={3}
            disabled={isLocked}
            value={bulletin.additionalObservations}
            onChange={(e) => setField('additionalObservations', e.target.value)}
            placeholder="Preencher os registros de forma legível, informando horários, quilometragem e serviço realizado."
            className="w-full px-3 py-2 bdt-input rounded-md"
          />
        </div>
      </section>
    </div>
  );
});
