import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Edit3,
  Lock,
  OctagonAlert,
  Plus,
  Printer,
  Radio,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BulletinTrip,
  RoadSeverity,
  RouteCheckResponse,
  TrafficBulletin,
  UserRole,
} from '../types';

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
  onAddTrip: (trip: Omit<BulletinTrip, 'id' | 'ownerId' | 'bulletinId'>) => Promise<void>;
  onUpdateTrip: (trip: BulletinTrip) => Promise<void>;
  onDeleteTrip: (tripId: string) => Promise<void>;
  onOpenReport: () => void;
}

function TripSeverityLabel({ severity }: { severity: RoadSeverity }) {
  if (severity === 'livre') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Livre</span>
      </span>
    );
  }
  if (severity === 'moderado') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Moderado</span>
      </span>
    );
  }
  if (severity === 'critico') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap">
        <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
        <span>Crítico</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
      <Compass className="w-3.5 h-3.5 shrink-0" />
      <span>Não verificado</span>
    </span>
  );
}

export function TripLogView({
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
}: TripLogViewProps) {
  const isFinalized = bulletin.status === 'finalizado';
  const canEditFinalized = userRole === 'admin' || userRole === 'gestor';
  const isLocked = isFinalized && !(canEditFinalized && isEditingFinalized);

  const [newDest, setNewDest] = useState('');
  const [newOs, setNewOs] = useState('');
  const [newDepTime, setNewDepTime] = useState('');
  const [newDepKm, setNewDepKm] = useState<number>(bulletin.currentKm || 0);
  const [newArrTime, setNewArrTime] = useState('');
  const [newArrKm, setNewArrKm] = useState<number>(0);
  const [newService, setNewService] = useState('');
  const [newNextDep, setNewNextDep] = useState('');
  const [checkingTripId, setCheckingTripId] = useState<string | null>(null);
  const [tripError, setTripError] = useState<string | null>(null);

  React.useEffect(() => {
    setNewDepKm(bulletin.currentKm || 0);
  }, [bulletin.id, bulletin.currentKm]);

  const setField = <K extends keyof TrafficBulletin>(key: K, val: TrafficBulletin[K]) => {
    onChangeBulletin((prev) => ({ ...prev, [key]: val }));
  };

  const handleAddRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDest.trim()) return;
    setTripError(null);

    try {
      await onAddTrip({
        orderIndex: trips.length + 1,
        destination: newDest.trim(),
        serviceOrderNumber: newOs.trim(),
        departureTime: newDepTime,
        departureKm: Number(newDepKm) || 0,
        arrivalTime: newArrTime,
        arrivalKm: Number(newArrKm) || 0,
        serviceExecuted: newService.trim(),
        nextDepartureTime: newNextDep,
        roadConditionSummary: '',
        roadConditionSeverity: 'desconhecido',
      });
      setNewDest('');
      setNewOs('');
      setNewDepTime('');
      setNewDepKm(Number(newArrKm) || bulletin.currentKm || 0);
      setNewArrTime('');
      setNewArrKm(0);
      setNewService('');
      setNewNextDep('');
    } catch (err: any) {
      setTripError(err?.message || 'Erro ao adicionar deslocamento.');
    }
  };

  const handleCheckTripRoute = async (trip: BulletinTrip) => {
    setCheckingTripId(trip.id);
    setTripError(null);
    try {
      const resp = await fetch('/api/traffic/route-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trip.destination,
          origin: bulletin.residenceAddress || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Não foi possível verificar a via deste destino.');
      }
      const routeData = data as RouteCheckResponse;
      await onUpdateTrip({
        ...trip,
        roadConditionSeverity: routeData.severity,
        roadConditionSummary: `${routeData.statusLabel}: ${routeData.summary}`.slice(0, 400),
      });
    } catch (err: any) {
      setTripError(err?.message || 'Falha ao consultar tráfego para o destino.');
    } finally {
      setCheckingTripId(null);
    }
  };

  const totalDistanceKm = trips.reduce((sum, t) => {
    if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
      return sum + (t.arrivalKm - t.departureKm);
    }
    return sum;
  }, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium text-slate-500">
            BDT Nº <span className="font-mono">{bulletin.bulletinNumber}</span> ·{' '}
            {isSavedBulletin ? 'Boletim Salvo' : 'Em Preenchimento'}
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 tracking-tight text-balance">
            Registro dos Deslocamentos do Dia
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
            <span>Deslocamentos: {trips.length}</span>
            <span aria-hidden="true">·</span>
            <span>Distância Apurada: {totalDistanceKm} km</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCreateNewBulletin}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Boletim</span>
          </button>

          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir BDT</span>
          </button>

          {isFinalized && canEditFinalized && !isEditingFinalized && (
            <button
              type="button"
              onClick={() => onToggleEditFinalized(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700 transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4" />
              <span>Editar BDT Finalizado</span>
            </button>
          )}

          {isFinalized && canEditFinalized && isEditingFinalized && (
            <button
              type="button"
              onClick={() => onToggleEditFinalized(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>Encerrar Edição</span>
            </button>
          )}

          {!isLocked && (
            <>
              <button
                type="button"
                onClick={onSaveBulletin}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  <span>Finalizar BDT</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {saveFeedback && (
        <div className="px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-800 no-print">
          {saveFeedback}
        </div>
      )}

      {/* Top Row: Residence -> Company (Matches Page 2 Top Table) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4 pb-2 border-b border-slate-200">
          Deslocamento Inicial (Residência → Empresa)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Endereço Residência
            </label>
            <input
              type="text"
              disabled={isLocked}
              value={bulletin.residenceAddress}
              onChange={(e) => setField('residenceAddress', e.target.value)}
              placeholder="Rua, bairro e município de partida"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Hora Saída</label>
            <input
              type="time"
              disabled={isLocked}
              value={bulletin.residenceDepartureTime}
              onChange={(e) => setField('residenceDepartureTime', e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">KM Saída</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={bulletin.residenceDepartureKm}
              onChange={(e) => setField('residenceDepartureKm', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Chegada na Empresa
            </label>
            <input
              type="time"
              disabled={isLocked}
              value={bulletin.companyArrivalTime}
              onChange={(e) => setField('companyArrivalTime', e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">KM Chegada</label>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={bulletin.companyArrivalKm}
              onChange={(e) => setField('companyArrivalKm', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
        </div>
      </section>

      {/* Add New Trip Form */}
      {!isLocked && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 no-print">
          <h2 className="text-sm font-semibold text-slate-900 mb-4 pb-2 border-b border-slate-200">
            Adicionar Novo Deslocamento / O.S.
          </h2>
          <form onSubmit={handleAddRow} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Destino (Nome e endereço completo do destino)
              </label>
              <input
                type="text"
                required
                value={newDest}
                onChange={(e) => setNewDest(e.target.value)}
                placeholder="Ex: Subestação Duque de Caxias - Rod. Washington Luís km 115"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Nº O.S.</label>
              <input
                type="text"
                value={newOs}
                onChange={(e) => setNewOs(e.target.value)}
                placeholder="OS-2026-104"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Hora Saída</label>
              <input
                type="time"
                value={newDepTime}
                onChange={(e) => setNewDepTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">KM Partida</label>
              <input
                type="number"
                min={0}
                value={newDepKm}
                onChange={(e) => setNewDepKm(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Hora Chegada</label>
              <input
                type="time"
                value={newArrTime}
                onChange={(e) => setNewArrTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">KM Chegada</label>
              <input
                type="number"
                min={0}
                value={newArrKm}
                onChange={(e) => setNewArrKm(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Serviço Executado (Descrição e quantidade)
              </label>
              <input
                type="text"
                value={newService}
                onChange={(e) => setNewService(e.target.value)}
                placeholder="Ex: Vistoria preventiva · 2 un"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Hora Saída (Retorno)
              </label>
              <input
                type="time"
                value={newNextDep}
                onChange={(e) => setNewNextDep(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {tripError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          {tripError}
        </div>
      )}

      {/* Trips Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Destino</th>
                <th className="py-3 px-3 whitespace-nowrap">Nº O.S.</th>
                <th className="py-3 px-3 whitespace-nowrap">Saída</th>
                <th className="py-3 px-3 whitespace-nowrap text-right">KM Partida</th>
                <th className="py-3 px-3 whitespace-nowrap">Chegada</th>
                <th className="py-3 px-3 whitespace-nowrap text-right">KM Chegada</th>
                <th className="py-3 px-3">Serviço Executado</th>
                <th className="py-3 px-3 whitespace-nowrap">Hora Saída</th>
                <th className="py-3 px-3">Condição da Via (Tempo Real)</th>
                {!isLocked && <th className="py-3 px-3 text-right no-print">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
              {trips.length === 0 ? (
                <tr>
                  <td colSpan={isLocked ? 9 : 10} className="py-10 px-4 text-center text-slate-500">
                    Nenhum deslocamento registrado neste boletim. Utilize o formulário acima para registrar a primeira saída.
                  </td>
                </tr>
              ) : (
                trips.map((trip) => (
                  <tr key={trip.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-medium text-slate-900 min-w-[200px]">
                      {trip.destination}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {trip.serviceOrderNumber || '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {trip.departureTime || '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 tabular-nums text-right whitespace-nowrap">
                      {trip.departureKm}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {trip.arrivalTime || '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 tabular-nums text-right whitespace-nowrap">
                      {trip.arrivalKm}
                    </td>
                    <td className="py-3 px-3 text-slate-700 min-w-[160px]">
                      {trip.serviceExecuted || '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {trip.nextDepartureTime || '—'}
                    </td>
                    <td className="py-3 px-3 min-w-[210px] space-y-1">
                      <TripSeverityLabel severity={trip.roadConditionSeverity} />
                      {trip.roadConditionSummary && (
                        <p className="text-xs text-slate-600 leading-snug">
                          {trip.roadConditionSummary}
                        </p>
                      )}
                    </td>
                    {!isLocked && (
                      <td className="py-3 px-3 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={checkingTripId === trip.id}
                            onClick={() => handleCheckTripRoute(trip)}
                            title="Consultar condições da via em tempo real"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#0B3B66] text-[#0B3B66] rounded hover:bg-[#0B3B66]/5 disabled:opacity-50 transition-colors"
                          >
                            <Radio className="w-3.5 h-3.5" />
                            <span>
                              {checkingTripId === trip.id ? 'Consultando...' : 'Via Agora'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteTrip(trip.id)}
                            aria-label="Remover deslocamento"
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer Sign-offs & Observations (Matches PDF Page 2 Bottom) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Motorista / Condutor (Assinatura / Matrícula)
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={bulletin.driverSignature}
                onChange={(e) => setField('driverSignature', e.target.value)}
                placeholder="Nome completo ou assinatura digital"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Equipe</label>
            <input
              type="text"
              disabled={isLocked}
              value={bulletin.team}
              onChange={(e) => setField('team', e.target.value)}
              placeholder="Nomes dos integrantes da equipe em campo"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Demais Observações
          </label>
          <textarea
            rows={3}
            disabled={isLocked}
            value={bulletin.additionalObservations}
            onChange={(e) => setField('additionalObservations', e.target.value)}
            placeholder="Preencher os registros de forma legível, informando horários, quilometragem e serviço realizado."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
          />
        </div>
      </section>
    </div>
  );
}
