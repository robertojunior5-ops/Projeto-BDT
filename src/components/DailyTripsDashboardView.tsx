import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Car,
  Clock,
  Columns3,
  ExternalLink,
  GanttChart,
  LayoutGrid,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  Search,
  User,
} from 'lucide-react';
import { authFetch } from '../lib/authClient';
import type {
  DailyVehicleBulletinSummary,
  DailyVehicleDashboardResponse,
  DailyVehicleGroup,
  DailyVehicleTripEntry,
  DashboardViewMode,
  UserRole,
} from '../types';

const DASHBOARD_MODE_STORAGE_KEY = 'bdt_dashboard_view_mode_v1';

interface DailyTripsDashboardViewProps {
  userRole: UserRole;
  onOpenBulletinById: (bulletinId: string) => Promise<void> | void;
  onGoToTripsTab: () => void;
}

const VIEW_OPTIONS: {
  id: DashboardViewMode;
  optionLabel: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'executiva',
    optionLabel: 'Opção 1',
    title: 'Visão Executiva por Frota',
    subtitle: 'Comparativo de KM e painéis organizados por veículo',
    icon: LayoutGrid,
  },
  {
    id: 'timeline',
    optionLabel: 'Opção 2',
    title: 'Linha do Tempo Operacional',
    subtitle: 'Horários e duração dos deslocamentos na jornada do dia',
    icon: GanttChart,
  },
  {
    id: 'mestre_detalhe',
    optionLabel: 'Opção 3',
    title: 'Painel Mestre-Detalhe',
    subtitle: 'Lista rápida de veículos com dossiê operacional completo',
    icon: Columns3,
  },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readStoredViewMode(): DashboardViewMode {
  try {
    const raw = window.localStorage.getItem(DASHBOARD_MODE_STORAGE_KEY);
    if (raw === 'executiva' || raw === 'timeline' || raw === 'mestre_detalhe') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'executiva';
}

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatDuration(depTime: string, arrTime: string): string {
  const start = parseTimeToMinutes(depTime);
  const end = parseTimeToMinutes(arrTime);
  if (start === null || end === null || end <= start) return '—';
  const mins = end - start;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatReleaseText(status: DailyVehicleBulletinSummary['fleetReleased']): string {
  if (status === 'liberado') return 'Liberado';
  if (status === 'nao_liberado') return 'Não Liberado';
  return 'Pendente';
}

function filterVehicles(vehicles: DailyVehicleGroup[], query: string): DailyVehicleGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return vehicles;

  return vehicles
    .map((v) => {
      const matchesVehicleHeader =
        v.plate.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.drivers.some((d) => d.toLowerCase().includes(q)) ||
        v.sectors.some((s) => s.toLowerCase().includes(q));

      if (matchesVehicleHeader) return v;

      const matchingTrips = v.trips.filter(
        (t) =>
          t.destination.toLowerCase().includes(q) ||
          t.serviceOrderNumber.toLowerCase().includes(q) ||
          t.mechanic.toLowerCase().includes(q) ||
          t.serviceExecuted.toLowerCase().includes(q) ||
          t.bulletinNumber.toLowerCase().includes(q)
      );

      if (matchingTrips.length === 0) return null;

      return {
        ...v,
        trips: matchingTrips,
        tripCount: matchingTrips.length,
        totalDistanceKm: matchingTrips.reduce((s, t) => s + t.distanceKm, 0),
      };
    })
    .filter((v): v is DailyVehicleGroup => v !== null);
}

// =============================================================================
// OPÇÃO 1 — VISÃO EXECUTIVA POR FROTA
// =============================================================================
function ExecutiveFleetView({
  vehicles,
  onOpenBulletin,
}: {
  vehicles: DailyVehicleGroup[];
  onOpenBulletin: (bulletinId: string) => void;
}) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const maxVehicleKm = useMemo(
    () => Math.max(1, ...vehicles.map((v) => v.totalDistanceKm)),
    [vehicles]
  );

  const displayedVehicles = useMemo(() => {
    if (!focusedKey) return vehicles;
    const found = vehicles.filter((v) => v.vehicleKey === focusedKey);
    return found.length > 0 ? found : vehicles;
  }, [vehicles, focusedKey]);

  return (
    <div className="space-y-6">
      {/* Horizontal Fleet Distance Comparison Chart */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b bdt-border">
          <div>
            <h2 className="text-sm font-semibold">
              Comparativo de Distância e Viagens por Veículo
            </h2>
            <p className="text-xs bdt-text-muted">
              Clique em um veículo na barra abaixo para focar seus deslocamentos ou exibir toda a frota.
            </p>
          </div>
          {focusedKey && (
            <button
              type="button"
              onClick={() => setFocusedKey(null)}
              className="bdt-btn-secondary px-3 py-1.5 text-xs font-medium rounded-md self-start sm:self-center whitespace-nowrap"
            >
              Mostrar todos os veículos ({vehicles.length})
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {vehicles.map((v) => {
            const widthPct =
              v.totalDistanceKm > 0
                ? Math.max(6, Math.round((v.totalDistanceKm / maxVehicleKm) * 100))
                : 3;
            const isSelected = focusedKey === v.vehicleKey;
            return (
              <button
                key={v.vehicleKey}
                type="button"
                onClick={() =>
                  setFocusedKey((prev) => (prev === v.vehicleKey ? null : v.vehicleKey))
                }
                className="w-full text-left rounded-md p-2.5 transition-colors border"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-sm">{v.plate}</span>
                    {v.model && (
                      <span className="bdt-text-secondary truncate">{v.model}</span>
                    )}
                    {v.drivers.length > 0 && (
                      <>
                        <span className="bdt-text-muted" aria-hidden="true">·</span>
                        <span className="bdt-text-muted truncate">{v.drivers.join(', ')}</span>
                      </>
                    )}
                  </div>
                  <div className="font-mono tabular-nums font-semibold shrink-0">
                    <span>{v.totalDistanceKm} km</span>
                    <span className="mx-1.5 bdt-text-muted">·</span>
                    <span style={{ color: 'var(--accent-soft-text)' }}>
                      {v.tripCount} deslocamento(s)
                    </span>
                  </div>
                </div>

                <div
                  className="h-2.5 w-full rounded-sm overflow-hidden"
                  style={{ backgroundColor: 'var(--surface-panel)' }}
                >
                  <div
                    className="h-full rounded-sm transition-all"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Per-Vehicle Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {displayedVehicles.map((vehicle) => (
          <section
            key={vehicle.vehicleKey}
            className="bdt-panel rounded-lg overflow-hidden flex flex-col"
          >
            {/* Vehicle Header */}
            <div className="p-4 sm:p-5 bdt-panel-subtle border-x-0 border-t-0 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base font-bold tracking-wide">
                    {vehicle.plate}
                  </span>
                  {vehicle.model && (
                    <span className="text-sm font-medium bdt-text-secondary">
                      {vehicle.model}
                      {vehicle.year ? ` (${vehicle.year})` : ''}
                    </span>
                  )}
                </div>
                <div className="text-xs bdt-text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Condutor: {vehicle.drivers.join(', ') || 'Não informado'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Setor: {vehicle.sectors.join(', ') || '—'}</span>
                </div>
              </div>

              <div className="text-left sm:text-right font-mono tabular-nums text-xs shrink-0">
                <div className="text-sm font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                  {vehicle.totalDistanceKm} km no dia
                </div>
                <div className="bdt-text-muted">
                  {vehicle.tripCount} viagem(ns) · KM {vehicle.currentKm}
                </div>
              </div>
            </div>

            {/* Associated BDT Links Strip */}
            <div className="px-4 py-2.5 border-b bdt-border flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 bdt-text-secondary font-mono tabular-nums">
                <span>
                  Combustível: {vehicle.fuelInitial}% → {vehicle.fuelFinal}%
                </span>
                {vehicle.totalRefueledLiters > 0 && (
                  <span>Abastecido: +{vehicle.totalRefueledLiters} L</span>
                )}
                {vehicle.firstDepartureTime && (
                  <span>
                    Janela: {vehicle.firstDepartureTime} – {vehicle.lastArrivalTime || 'em curso'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {vehicle.bulletins.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpenBulletin(b.id)}
                    className="inline-flex items-center gap-1 text-xs font-mono font-semibold underline-offset-2 hover:underline py-1"
                    style={{ color: 'var(--accent-soft-text)' }}
                    title={`Abrir boletim ${b.bulletinNumber}`}
                  >
                    <span>{b.bulletinNumber}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Vehicle Trips List */}
            {vehicle.trips.length === 0 ? (
              <div className="p-6 text-center text-xs bdt-text-muted">
                Boletim aberto para este veículo nesta data, ainda sem deslocamentos registrados.
              </div>
            ) : (
              <div className="divide-y bdt-border flex-1">
                {vehicle.trips.map((trip, idx) => (
                  <div
                    key={trip.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <span className="font-mono font-semibold bdt-text-muted shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="font-semibold text-sm break-words">
                          {trip.destination}
                        </span>
                      </div>
                      <div className="pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 bdt-text-secondary">
                        {trip.serviceOrderNumber && (
                          <span>Local: {trip.serviceOrderNumber}</span>
                        )}
                        {trip.mechanic && (
                          <span>
                            {trip.serviceOrderNumber ? '· ' : ''}Mecânico: {trip.mechanic}
                          </span>
                        )}
                        {trip.serviceExecuted && (
                          <span>
                            {trip.serviceOrderNumber || trip.mechanic ? '· ' : ''}
                            {trip.serviceExecuted}
                          </span>
                        )}
                        {!trip.serviceOrderNumber && !trip.mechanic && !trip.serviceExecuted && (
                          <span className="bdt-text-muted">Sem descrição de serviço</span>
                        )}
                      </div>
                    </div>

                    <div className="pl-6 sm:pl-0 sm:text-right font-mono tabular-nums shrink-0 space-y-0.5">
                      <div className="font-semibold">
                        {trip.departureTime || '--:--'} → {trip.arrivalTime || '--:--'}
                      </div>
                      <div className="bdt-text-muted">
                        {trip.departureKm} → {trip.arrivalKm} km ({trip.distanceKm} km)
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// OPÇÃO 2 — LINHA DO TEMPO OPERACIONAL (GANTT / JORNADA DIÁRIA POR VEÍCULO)
// =============================================================================
const TIMELINE_START_HOUR = 5;
const TIMELINE_END_HOUR = 23;
const TIMELINE_TOTAL_MINUTES = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;
const TIMELINE_HOURS = Array.from(
  { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR + 1 },
  (_, i) => TIMELINE_START_HOUR + i
);

function computeTimelineBarGeometry(trip: DailyVehicleTripEntry, fallbackIndex: number) {
  const startMin = parseTimeToMinutes(trip.departureTime);
  const endMin = parseTimeToMinutes(trip.arrivalTime || trip.nextDepartureTime);

  const originMin = TIMELINE_START_HOUR * 60;
  if (startMin === null) {
    // Fallback proportional slot when driver didn't record departure time
    const leftPct = Math.min(82, fallbackIndex * 14);
    return { leftPct, widthPct: 12, hasExactTime: false };
  }

  const clampedStart = Math.max(originMin, Math.min(TIMELINE_END_HOUR * 60 - 20, startMin));
  const rawEnd =
    endMin !== null && endMin > clampedStart
      ? endMin
      : clampedStart + 45;
  const clampedEnd = Math.min(TIMELINE_END_HOUR * 60, rawEnd);

  const leftPct = ((clampedStart - originMin) / TIMELINE_TOTAL_MINUTES) * 100;
  const widthPct = Math.max(
    4.5,
    ((clampedEnd - clampedStart) / TIMELINE_TOTAL_MINUTES) * 100
  );

  return {
    leftPct,
    widthPct: Math.min(100 - leftPct, widthPct),
    hasExactTime: true,
  };
}

function OperationalTimelineView({
  vehicles,
  onOpenBulletin,
}: {
  vehicles: DailyVehicleGroup[];
  onOpenBulletin: (bulletinId: string) => void;
}) {
  const allTrips = useMemo(() => vehicles.flatMap((v) => v.trips), [vehicles]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(
    () => allTrips[0]?.id ?? null
  );

  useEffect(() => {
    if (allTrips.length === 0) {
      setSelectedTripId(null);
      return;
    }
    if (!selectedTripId || !allTrips.some((t) => t.id === selectedTripId)) {
      setSelectedTripId(allTrips[0].id);
    }
  }, [allTrips, selectedTripId]);

  const selectedTrip = useMemo(
    () => allTrips.find((t) => t.id === selectedTripId) ?? null,
    [allTrips, selectedTripId]
  );

  return (
    <div className="space-y-6">
      {/* Desktop Horizontal Gantt Timeline */}
      <section className="hidden lg:block bdt-panel rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bdt-panel-subtle border-x-0 border-t-0 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold">
              Linha do Tempo por Veículo (05:00 – 23:00)
            </h2>
            <p className="text-xs bdt-text-muted">
              Clique em qualquer trecho na faixa horária para inspecionar quilometragem, local, mecânico e serviço executado.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums bdt-text-secondary">
            {vehicles.length} veículo(s) · {allTrips.length} trecho(s)
          </div>
        </div>

        {/* Hour Scale Header */}
        <div className="grid grid-cols-12 border-b bdt-border text-[11px] font-mono tabular-nums bdt-text-muted">
          <div className="col-span-3 px-4 py-2 font-sans font-semibold border-r bdt-border">
            Veículo / Condutor
          </div>
          <div className="col-span-9 relative h-8 flex items-center">
            {TIMELINE_HOURS.filter((h) => h % 2 === 1).map((hour) => {
              const pct = ((hour - TIMELINE_START_HOUR) / (TIMELINE_END_HOUR - TIMELINE_START_HOUR)) * 100;
              return (
                <span
                  key={hour}
                  className="absolute -translate-x-1/2"
                  style={{ left: `${pct}%` }}
                >
                  {String(hour).padStart(2, '0')}h
                </span>
              );
            })}
          </div>
        </div>

        {/* Vehicle Rows */}
        <div className="divide-y bdt-border">
          {vehicles.map((vehicle) => (
            <div key={vehicle.vehicleKey} className="grid grid-cols-12 items-stretch">
              <div className="col-span-3 px-4 py-3 border-r bdt-border space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm">{vehicle.plate}</span>
                  <span className="text-xs font-mono tabular-nums font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                    {vehicle.totalDistanceKm} km
                  </span>
                </div>
                <div className="text-xs bdt-text-secondary truncate">
                  {vehicle.model || 'Veículo sem modelo'}
                </div>
                <div className="text-[11px] bdt-text-muted truncate">
                  {vehicle.drivers.join(', ') || 'Sem motorista'} · {vehicle.tripCount} desloc.
                </div>
              </div>

              <div className="col-span-9 relative min-h-[68px] px-2 py-2 flex items-center">
                {/* Vertical Grid Hairlines */}
                {TIMELINE_HOURS.filter((h) => h % 2 === 1).map((hour) => {
                  const pct =
                    ((hour - TIMELINE_START_HOUR) / (TIMELINE_END_HOUR - TIMELINE_START_HOUR)) * 100;
                  return (
                    <div
                      key={hour}
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 border-l opacity-35 pointer-events-none"
                      style={{ left: `${pct}%`, borderColor: 'var(--border-subtle)' }}
                    />
                  );
                })}

                {vehicle.trips.length === 0 ? (
                  <span className="text-xs bdt-text-muted pl-2">
                    Sem deslocamentos registrados nesta data
                  </span>
                ) : (
                  <div className="relative w-full h-11">
                    {vehicle.trips.map((trip, idx) => {
                      const geom = computeTimelineBarGeometry(trip, idx);
                      const isSelected = trip.id === selectedTripId;
                      return (
                        <button
                          key={trip.id}
                          type="button"
                          onClick={() => setSelectedTripId(trip.id)}
                          title={`${trip.destination} (${trip.departureTime || '?'} - ${trip.arrivalTime || '?'})`}
                          className="absolute top-1 h-9 rounded-md px-2 text-left transition-all overflow-hidden border flex flex-col justify-center"
                          style={{
                            left: `${geom.leftPct}%`,
                            width: `${geom.widthPct}%`,
                            backgroundColor: isSelected
                              ? 'var(--accent)'
                              : 'var(--accent-soft)',
                            color: isSelected
                              ? 'var(--accent-contrast)'
                              : 'var(--text-primary)',
                            borderColor: 'var(--accent)',
                            zIndex: isSelected ? 20 : 10,
                          }}
                        >
                          <span className="text-[11px] font-semibold truncate leading-tight">
                            {trip.destination}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums opacity-85 truncate leading-tight">
                            {trip.departureTime || '--:--'} · {trip.distanceKm} km
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Mobile Vertical Chronological Timeline */}
      <div className="lg:hidden space-y-4">
        {vehicles.map((vehicle) => (
          <section key={vehicle.vehicleKey} className="bdt-panel rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b bdt-border">
              <div>
                <div className="font-mono font-bold text-sm">{vehicle.plate}</div>
                <div className="text-xs bdt-text-muted">
                  {vehicle.model || 'Veículo'} · {vehicle.drivers.join(', ') || '—'}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums text-xs">
                <div className="font-bold" style={{ color: 'var(--accent-soft-text)' }}>
                  {vehicle.totalDistanceKm} km
                </div>
                <div className="bdt-text-muted">{vehicle.tripCount} desloc.</div>
              </div>
            </div>

            {vehicle.trips.length === 0 ? (
              <div className="text-xs bdt-text-muted py-2">Sem deslocamentos lançados.</div>
            ) : (
              <div className="space-y-2.5 pl-3 border-l bdt-border">
                {vehicle.trips.map((trip) => {
                  const isSelected = trip.id === selectedTripId;
                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => setSelectedTripId(trip.id)}
                      className="w-full text-left p-3 rounded-md border transition-colors space-y-1 min-h-[44px]"
                      style={{
                        backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                        borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                        <span className="font-semibold" style={{ color: 'var(--accent-soft-text)' }}>
                          {trip.departureTime || '--:--'} → {trip.arrivalTime || '--:--'}
                        </span>
                        <span>{trip.distanceKm} km</span>
                      </div>
                      <div className="text-sm font-semibold break-words">{trip.destination}</div>
                      {(trip.serviceOrderNumber || trip.mechanic) && (
                        <div className="text-xs bdt-text-muted">
                          {[
                            trip.serviceOrderNumber ? `Local: ${trip.serviceOrderNumber}` : '',
                            trip.mechanic ? `Mecânico: ${trip.mechanic}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {trip.serviceExecuted && (
                        <div className="text-xs bdt-text-secondary">{trip.serviceExecuted}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Selected Trip Detail Inspector */}
      {selectedTrip && (
        <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b bdt-border">
            <div>
              <div className="text-xs font-medium bdt-text-muted">
                Detalhes do Trecho Selecionado ·{' '}
                <span className="font-mono">{selectedTrip.plate}</span> ·{' '}
                <span className="font-mono">{selectedTrip.bulletinNumber}</span>
              </div>
              <h3 className="mt-0.5 text-base font-bold break-words">
                {selectedTrip.destination}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenBulletin(selectedTrip.bulletinId)}
              className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md self-start sm:self-center whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Abrir Boletim {selectedTrip.bulletinNumber}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 text-xs">
            <div className="bdt-panel-subtle rounded-md p-2.5">
              <span className="block bdt-text-muted">Condutor</span>
              <span className="font-semibold">{selectedTrip.driverName || '—'}</span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5">
              <span className="block bdt-text-muted">Local</span>
              <span className="font-semibold">
                {selectedTrip.serviceOrderNumber || '—'}
              </span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5">
              <span className="block bdt-text-muted">Mecânico</span>
              <span className="font-semibold">
                {selectedTrip.mechanic || '—'}
              </span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5 font-mono tabular-nums">
              <span className="block bdt-text-muted font-sans">Partida</span>
              <span className="font-semibold">
                {selectedTrip.departureTime || '--:--'} ({selectedTrip.departureKm} km)
              </span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5 font-mono tabular-nums">
              <span className="block bdt-text-muted font-sans">Chegada</span>
              <span className="font-semibold">
                {selectedTrip.arrivalTime || '--:--'} ({selectedTrip.arrivalKm} km)
              </span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5 font-mono tabular-nums">
              <span className="block bdt-text-muted font-sans">Distância / Duração</span>
              <span className="font-semibold">
                {selectedTrip.distanceKm} km ·{' '}
                {formatDuration(selectedTrip.departureTime, selectedTrip.arrivalTime)}
              </span>
            </div>
            <div className="bdt-panel-subtle rounded-md p-2.5 col-span-2 sm:col-span-1">
              <span className="block bdt-text-muted">Serviço Executado</span>
              <span className="font-semibold">{selectedTrip.serviceExecuted || '—'}</span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

// =============================================================================
// OPÇÃO 3 — PAINEL MESTRE-DETALHE DA FROTA
// =============================================================================
function MasterDetailFleetView({
  vehicles,
  onOpenBulletin,
}: {
  vehicles: DailyVehicleGroup[];
  onOpenBulletin: (bulletinId: string) => void;
}) {
  const [sortBy, setSortBy] = useState<'trips' | 'km' | 'plate'>('trips');
  const [selectedKey, setSelectedKey] = useState<string>(() => vehicles[0]?.vehicleKey ?? '');

  const sortedVehicles = useMemo(() => {
    const copy = [...vehicles];
    copy.sort((a, b) => {
      if (sortBy === 'km') return b.totalDistanceKm - a.totalDistanceKm;
      if (sortBy === 'plate') return a.plate.localeCompare(b.plate);
      if (b.tripCount !== a.tripCount) return b.tripCount - a.tripCount;
      return b.totalDistanceKm - a.totalDistanceKm;
    });
    return copy;
  }, [vehicles, sortBy]);

  useEffect(() => {
    if (sortedVehicles.length === 0) {
      setSelectedKey('');
      return;
    }
    if (!selectedKey || !sortedVehicles.some((v) => v.vehicleKey === selectedKey)) {
      setSelectedKey(sortedVehicles[0].vehicleKey);
    }
  }, [sortedVehicles, selectedKey]);

  const activeVehicle = useMemo(
    () => sortedVehicles.find((v) => v.vehicleKey === selectedKey) ?? sortedVehicles[0] ?? null,
    [sortedVehicles, selectedKey]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Master Fleet List */}
      <aside className="lg:col-span-4 bdt-panel rounded-lg overflow-hidden">
        <div className="px-4 py-3 bdt-panel-subtle border-x-0 border-t-0 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">
            Veículos ({sortedVehicles.length})
          </span>
          <select
            aria-label="Ordenar veículos"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'trips' | 'km' | 'plate')}
            className="px-2 py-1 text-xs bdt-input rounded"
          >
            <option value="trips">Mais deslocamentos</option>
            <option value="km">Maior KM rodado</option>
            <option value="plate">Placa (A–Z)</option>
          </select>
        </div>

        <div className="divide-y bdt-border max-h-[540px] overflow-y-auto">
          {sortedVehicles.map((v) => {
            const isSelected = v.vehicleKey === activeVehicle?.vehicleKey;
            return (
              <button
                key={v.vehicleKey}
                type="button"
                onClick={() => setSelectedKey(v.vehicleKey)}
                className="w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 min-h-[56px]"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-mono text-sm font-bold"
                      style={{ color: isSelected ? 'var(--accent-soft-text)' : 'var(--text-primary)' }}
                    >
                      {v.plate}
                    </span>
                    {v.model && (
                      <span className="text-xs bdt-text-secondary truncate">{v.model}</span>
                    )}
                  </div>
                  <div className="text-xs bdt-text-muted truncate">
                    {v.drivers.join(', ') || 'Motorista não informado'}
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums text-xs shrink-0">
                  <div className="font-semibold">{v.totalDistanceKm} km</div>
                  <div className="bdt-text-muted">{v.tripCount} trecho(s)</div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Vehicle Dossier */}
      {activeVehicle && (
        <section className="lg:col-span-8 bdt-panel rounded-lg overflow-hidden">
          {/* Vehicle Dossier Header */}
          <div className="p-4 sm:p-5 bdt-panel-subtle border-x-0 border-t-0 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs bdt-text-muted">Dossiê Operacional do Veículo</div>
                <h2 className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight flex flex-wrap items-center gap-2">
                  <span className="font-mono">{activeVehicle.plate}</span>
                  {activeVehicle.model && (
                    <span className="bdt-text-secondary font-semibold">
                      · {activeVehicle.model}
                    </span>
                  )}
                  {(activeVehicle.color || activeVehicle.year) && (
                    <span className="text-sm font-normal bdt-text-muted">
                      ({[activeVehicle.color, activeVehicle.year].filter(Boolean).join(' / ')})
                    </span>
                  )}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeVehicle.bulletins.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpenBulletin(b.id)}
                    className="bdt-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Abrir {b.bulletinNumber}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bdt-panel rounded-md p-2.5">
                <span className="block bdt-text-muted">Distância no Dia</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {activeVehicle.totalDistanceKm} km
                </span>
              </div>
              <div className="bdt-panel rounded-md p-2.5">
                <span className="block bdt-text-muted">Odômetro Atual</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {activeVehicle.currentKm} km
                </span>
              </div>
              <div className="bdt-panel rounded-md p-2.5">
                <span className="block bdt-text-muted">Combustível</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {activeVehicle.fuelInitial}% → {activeVehicle.fuelFinal}%
                </span>
              </div>
              <div className="bdt-panel rounded-md p-2.5">
                <span className="block bdt-text-muted">Boletins / Avarias</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {activeVehicle.bulletinCount} BDT · {activeVehicle.damageCount} avaria(s)
                </span>
              </div>
            </div>
          </div>

          {/* Initial Leg (Residence -> Company) if recorded */}
          {activeVehicle.bulletins.some((b) => b.residenceAddress || b.residenceDepartureTime) && (
            <div className="px-4 sm:px-5 py-3 border-b bdt-border text-xs space-y-1.5">
              <div className="font-semibold bdt-text-secondary">
                Deslocamento Inicial (Residência → Empresa)
              </div>
              <div className="space-y-1">
                {activeVehicle.bulletins.map((b) =>
                  b.residenceAddress || b.residenceDepartureTime ? (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 bdt-text-secondary"
                    >
                      <span>
                        <span className="font-mono font-semibold">{b.bulletinNumber}</span>
                        {' · '}
                        {b.residenceAddress || 'Endereço não informado'}
                      </span>
                      <span className="font-mono tabular-nums bdt-text-muted">
                        Saída {b.residenceDepartureTime || '--:--'} ({b.residenceDepartureKm} km) →
                        Empresa {b.companyArrivalTime || '--:--'} ({b.companyArrivalKm} km) · Frota:{' '}
                        {formatReleaseText(b.fleetReleased)}
                      </span>
                    </div>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* Trips Table / Mobile Cards */}
          {activeVehicle.trips.length === 0 ? (
            <div className="p-8 text-center text-xs bdt-text-muted">
              Nenhum deslocamento registrado para {activeVehicle.plate} nesta data.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y bdt-border">
                {activeVehicle.trips.map((trip, idx) => (
                  <div key={trip.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm">
                        {idx + 1}. {trip.destination}
                      </span>
                      <span className="font-mono font-bold tabular-nums shrink-0">
                        {trip.distanceKm} km
                      </span>
                    </div>
                    <div className="font-mono tabular-nums bdt-text-secondary">
                      {trip.departureTime || '--:--'} ({trip.departureKm} km) →{' '}
                      {trip.arrivalTime || '--:--'} ({trip.arrivalKm} km)
                    </div>
                    <div className="bdt-text-muted">
                      Local: {trip.serviceOrderNumber || '—'} · Mecânico: {trip.mechanic || '—'} ·{' '}
                      {trip.serviceExecuted || 'Sem descrição'}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bdt-panel-subtle border-x-0 border-t-0 text-xs font-semibold bdt-text-secondary">
                      <th className="py-2.5 px-4">#</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Local</th>
                      <th className="py-2.5 px-3">Mecânico</th>
                      <th className="py-2.5 px-3">Horário</th>
                      <th className="py-2.5 px-3 text-right">KM Part. → Cheg.</th>
                      <th className="py-2.5 px-3 text-right">Distância</th>
                      <th className="py-2.5 px-4">Serviço Executado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y bdt-border text-xs">
                    {activeVehicle.trips.map((trip, idx) => (
                      <tr key={trip.id}>
                        <td className="py-2.5 px-4 font-mono bdt-text-muted">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-2.5 px-3 font-medium">{trip.destination}</td>
                        <td className="py-2.5 px-3 bdt-text-secondary">
                          {trip.serviceOrderNumber || '—'}
                        </td>
                        <td className="py-2.5 px-3 bdt-text-secondary whitespace-nowrap">
                          {trip.mechanic || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums bdt-text-secondary whitespace-nowrap">
                          {trip.departureTime || '--:--'} → {trip.arrivalTime || '--:--'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right bdt-text-secondary whitespace-nowrap">
                          {trip.departureKm} → {trip.arrivalKm}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right font-semibold whitespace-nowrap">
                          {trip.distanceKm} km
                        </td>
                        <td className="py-2.5 px-4 bdt-text-secondary">
                          {trip.serviceExecuted || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

// =============================================================================
// MAIN DASHBOARD CONTAINER
// =============================================================================
export function DailyTripsDashboardView({
  userRole,
  onOpenBulletinById,
  onGoToTripsTab,
}: DailyTripsDashboardViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIso());
  const [viewMode, setViewMode] = useState<DashboardViewMode>(() => readStoredViewMode());
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<DailyVehicleDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await authFetch(
        `/api/dashboard/daily-trips?date=${encodeURIComponent(targetDate)}`
      );
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(
          body?.error || 'Não foi possível carregar os deslocamentos do dia.'
        );
      }
      setData(body as DailyVehicleDashboardResponse);
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar painel diário de veículos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(selectedDate);
  }, [selectedDate, loadDashboard]);

  const handleSelectViewMode = (mode: DashboardViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(DASHBOARD_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const filteredVehicles = useMemo(
    () => filterVehicles(data?.vehicles ?? [], searchQuery),
    [data, searchQuery]
  );

  const todayIso = getTodayIso();

  return (
    <div className="space-y-6">
      <figure className="relative h-36 sm:h-48 overflow-hidden rounded-3xl border bdt-border shadow-lg">
        <img
          src="/images/dashboard-frota.webp"
          alt="Vista aérea do pátio da frota ao entardecer"
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071426]/85 via-[#071426]/35 to-transparent" />
        <figcaption className="absolute bottom-4 left-5 right-5 text-white">
          <span className="inline-flex items-center gap-2 rounded-full bg-cyan-400/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-cyan-100 ring-1 ring-cyan-300/40 backdrop-blur">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Operação da frota
          </span>
          <span className="mt-2 block text-lg sm:text-2xl font-bold tracking-tight">
            Dashboard de Deslocamentos
          </span>
        </figcaption>
      </figure>
      {/* Page Title & Date Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium bdt-text-muted">
            {userRole === 'motorista'
              ? 'Seus deslocamentos registrados por veículo'
              : 'Visão consolidada da frota por veículo'}
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-balance">
            Dashboard de Deslocamentos do Dia
          </h1>
          <p className="mt-1 text-sm bdt-text-secondary">
            Acompanhe rotas, horários, quilometragem e condutores separados por veículo e alterne entre os 3 formatos de visualização.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <label htmlFor="dashboard-date-input" className="sr-only">
              Data do dashboard
            </label>
            <div className="relative flex items-center">
              <Calendar className="w-4 h-4 bdt-text-muted absolute left-3 pointer-events-none" />
              <input
                id="dashboard-date-input"
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="pl-9 pr-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
          </div>

          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className="bdt-btn-secondary px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap"
            >
              Hoje
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDashboard(selectedDate)}
            className="bdt-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* 3 Modern Dashboard Layout Options Switcher */}
      <section className="bdt-panel rounded-lg p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-semibold bdt-text-secondary">
            Escolha o formato do Dashboard (3 opções disponíveis)
          </span>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 bdt-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar placa, motorista, cliente, mecânico ou local..."
              className="w-full pl-9 pr-3 py-2 text-xs bdt-input rounded-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {VIEW_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isActive = viewMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectViewMode(opt.id)}
                className="text-left rounded-md p-3 border transition-colors flex items-start gap-3 min-h-[44px]"
                style={{
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                  borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div
                  className="p-2 rounded-md shrink-0 mt-0.5"
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'var(--surface-panel)',
                    color: isActive ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[11px] font-mono font-semibold" style={{ color: isActive ? 'var(--accent-soft-text)' : 'var(--text-muted)' }}>
                    {opt.optionLabel} {isActive ? '· Ativa' : ''}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold leading-snug">
                    {opt.title}
                  </div>
                  <p className="text-xs bdt-text-muted leading-snug">{opt.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="flex items-center justify-between text-xs bdt-text-muted">
            <span>Veículos no Dia</span>
            <Car className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {data ? data.summary.activeVehiclesCount : '—'}
          </div>
          <div className="text-xs bdt-text-secondary font-mono tabular-nums">
            {data ? `${data.summary.totalBulletins} boletim(ns)` : 'Carregando...'}
          </div>
        </div>

        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="flex items-center justify-between text-xs bdt-text-muted">
            <span>Deslocamentos</span>
            <Route className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {data ? data.summary.totalTrips : '—'}
          </div>
          <div className="text-xs bdt-text-secondary">Trechos operacionais</div>
        </div>

        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="flex items-center justify-between text-xs bdt-text-muted">
            <span>KM Percorrido</span>
            <MapPin className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {data ? `${data.summary.totalDistanceKm} km` : '—'}
          </div>
          <div className="text-xs bdt-text-secondary">Soma dos deslocamentos</div>
        </div>

        <div className="bdt-panel rounded-lg p-4 space-y-1">
          <div className="flex items-center justify-between text-xs bdt-text-muted">
            <span>Condutores Ativos</span>
            <User className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">
            {data ? data.summary.activeDriversCount : '—'}
          </div>
          <div className="text-xs bdt-text-secondary font-mono tabular-nums">
            {data
              ? `${data.summary.finalizedCount} fin. · ${data.summary.draftCount} rasc.`
              : '—'}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="bdt-panel rounded-lg p-8 space-y-4">
          <div className="h-5 w-48 rounded bdt-panel-subtle animate-pulse" />
          <div className="h-24 w-full rounded bdt-panel-subtle animate-pulse" />
          <div className="h-24 w-full rounded bdt-panel-subtle animate-pulse" />
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="bdt-panel rounded-lg p-8 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bdt-panel-subtle flex items-center justify-center">
            <Clock className="w-5 h-5 bdt-text-muted" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">
              {searchQuery
                ? 'Nenhum veículo ou deslocamento encontrado para este filtro'
                : `Nenhum deslocamento registrado em ${selectedDate}`}
            </h2>
            <p className="text-xs bdt-text-muted max-w-md mx-auto">
              {searchQuery
                ? 'Limpe o campo de busca ou selecione outra data para visualizar a frota.'
                : 'Registre os trajetos na aba Deslocamentos ou altere a data acima para consultar outro dia.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="bdt-btn-secondary px-4 py-2 text-xs font-semibold rounded-md"
              >
                Limpar Busca
              </button>
            )}
            <button
              type="button"
              onClick={onGoToTripsTab}
              className="bdt-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Ir para Deslocamentos</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      ) : (
        <>
          {viewMode === 'executiva' && (
            <ExecutiveFleetView
              vehicles={filteredVehicles}
              onOpenBulletin={(id) => void onOpenBulletinById(id)}
            />
          )}

          {viewMode === 'timeline' && (
            <OperationalTimelineView
              vehicles={filteredVehicles}
              onOpenBulletin={(id) => void onOpenBulletinById(id)}
            />
          )}

          {viewMode === 'mestre_detalhe' && (
            <MasterDetailFleetView
              vehicles={filteredVehicles}
              onOpenBulletin={(id) => void onOpenBulletinById(id)}
            />
          )}
        </>
      )}
    </div>
  );
}
