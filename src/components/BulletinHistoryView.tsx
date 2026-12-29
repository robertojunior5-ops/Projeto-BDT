import React, { useState } from 'react';
import {
  Edit3,
  FileBarChart2,
  FolderOpen,
  Lock,
  Printer,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { ScreenBanner } from './ScreenBanner';
import type { AdminReportFilters, TrafficBulletin, UserRole } from '../types';

interface BulletinHistoryViewProps {
  bulletins: TrafficBulletin[];
  userRole: UserRole;
  activeBulletinId: string;
  loading: boolean;
  openingReportId?: string | null;
  loadingAdminReport?: boolean;
  adminReportError?: string | null;
  onSelectBulletin: (bulletin: TrafficBulletin) => void;
  onEditFinalizedBulletin: (bulletin: TrafficBulletin) => void;
  onOpenReport: (bulletin: TrafficBulletin) => void;
  onOpenAdminReport: (filters: AdminReportFilters) => Promise<void>;
  onDeleteBulletin: (bulletinId: string) => Promise<void>;
}

export function BulletinHistoryView({
  bulletins,
  userRole,
  activeBulletinId,
  loading,
  openingReportId,
  loadingAdminReport,
  adminReportError,
  onSelectBulletin,
  onEditFinalizedBulletin,
  onOpenReport,
  onOpenAdminReport,
  onDeleteBulletin,
}: BulletinHistoryViewProps) {
  const [plateFilter, setPlateFilter] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'rascunho' | 'finalizado'>('all');

  const canAccessReports = userRole === 'admin' || userRole === 'gestor';
  const hasInvalidDateRange = Boolean(
    startDateFilter && endDateFilter && startDateFilter > endDateFilter
  );

  const hasActiveFilters = Boolean(
    plateFilter.trim() ||
      startDateFilter ||
      endDateFilter ||
      driverFilter.trim() ||
      searchTerm.trim() ||
      statusFilter !== 'all'
  );

  const clearFilters = () => {
    setPlateFilter('');
    setStartDateFilter('');
    setEndDateFilter('');
    setDriverFilter('');
    setSearchTerm('');
    setStatusFilter('all');
  };

  const filtered = bulletins.filter((b) => {
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    const plateQ = plateFilter.trim().toUpperCase();
    const matchesPlate = !plateQ || b.plate.toUpperCase().includes(plateQ);
    const matchesStart = !startDateFilter || b.date >= startDateFilter;
    const matchesEnd = !endDateFilter || b.date <= endDateFilter;
    const driverQ = driverFilter.trim().toLowerCase();
    const matchesDriver = !driverQ || b.driverName.toLowerCase().includes(driverQ);
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.bulletinNumber.toLowerCase().includes(q) ||
      b.model.toLowerCase().includes(q) ||
      b.sector.toLowerCase().includes(q);
    return (
      matchesStatus &&
      matchesPlate &&
      matchesStart &&
      matchesEnd &&
      matchesDriver &&
      matchesSearch
    );
  });

  const handlePreviewAdminReport = () => {
    if (hasInvalidDateRange) return;
    onOpenAdminReport({
      plate: plateFilter.trim().toUpperCase(),
      startDate: startDateFilter,
      endDate: endDateFilter,
      driverName: driverFilter.trim(),
      status: statusFilter,
    });
  };

  return (
    <div className="space-y-6">
      <ScreenBanner
        image="/images/historico-frota.webp"
        alt="Sala de controle com telas de mapas e registros da frota"
        eyebrow="Histórico BDT"
        title="Histórico de Boletins"
        subtitle="Todos os boletins registrados, prontos para consulta e auditoria."
      />
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-balance">
            Histórico de Boletins Diários de Tráfego
          </h1>
          <p className="mt-1 text-sm bdt-text-secondary">
            {canAccessReports
              ? `Visualização completa da frota · ${bulletins.length} BDT(s) registrados no sistema (${filtered.length} no filtro aplicado).`
              : 'Consulte seus boletins salvos e reabra rascunhos em preenchimento.'}
          </p>
        </div>

        {canAccessReports && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={Boolean(loadingAdminReport) || hasInvalidDateRange}
              onClick={handlePreviewAdminReport}
              className="w-full sm:w-auto bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <FileBarChart2 className="w-4 h-4 shrink-0" />
              <span>
                {loadingAdminReport
                  ? 'Gerando Pré-visualização...'
                  : 'Relatório do Filtro (Pré-visualização)'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Indexed Filter Bar */}
      <section className="bdt-panel rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Placa</label>
            <input
              type="text"
              value={plateFilter}
              onChange={(e) => setPlateFilter(e.target.value.toUpperCase())}
              placeholder="Ex: ABC-1D23"
              className="w-full px-3 py-2 font-mono uppercase bdt-input rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Data Inicial</label>
            <input
              type="date"
              value={startDateFilter}
              onChange={(e) => setStartDateFilter(e.target.value)}
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Data Final</label>
            <input
              type="date"
              value={endDateFilter}
              onChange={(e) => setEndDateFilter(e.target.value)}
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              Nome do Motorista
            </label>
            <input
              type="text"
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              placeholder="Ex: Carlos Silva"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t bdt-border">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-0 sm:min-w-[220px] max-w-md w-full">
              <Search className="w-4 h-4 bdt-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por Nº BDT, modelo ou setor..."
                className="w-full pl-9 pr-3 py-2 bdt-input rounded-md"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="bdt-btn-secondary inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bdt-panel-subtle rounded-lg w-full sm:w-auto">
            {(['all', 'rascunho', 'finalizado'] as const).map((st) => {
              const isSelected = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className="px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[32px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 text-center"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--surface-panel)',
                          color: 'var(--text-primary)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {st === 'all' ? 'Todos' : st === 'rascunho' ? 'Rascunhos' : 'Finalizados'}
                </button>
              );
            })}
          </div>
        </div>

        {hasInvalidDateRange && (
          <div className="p-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
            A data inicial não pode ser maior que a data final.
          </div>
        )}

        {adminReportError && (
          <div className="p-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
            {adminReportError}
          </div>
        )}
      </section>

      {loading ? (
        <div className="bdt-panel rounded-lg divide-y bdt-border">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="p-4 animate-pulse flex justify-between gap-4">
              <div className="space-y-2 flex-1 max-w-xs">
                <div className="h-4 bdt-panel-subtle rounded w-40" />
                <div className="h-3 bdt-panel-subtle rounded w-56" />
              </div>
              <div className="h-8 bdt-panel-subtle rounded w-24" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bdt-panel rounded-lg p-8 text-center space-y-3">
          <p className="text-sm font-semibold">
            Nenhum Boletim Diário de Tráfego encontrado
          </p>
          <p className="text-xs bdt-text-muted">
            {hasActiveFilters
              ? 'Ajuste ou limpe os filtros de placa, período ou motorista para visualizar outros registros.'
              : 'Preencha a inspeção veicular ou acesse a aba Deslocamentos para iniciar um novo boletim.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="bdt-btn-primary px-4 py-2 text-xs font-semibold rounded-md transition-colors"
            >
              Limpar Filtros
            </button>
          )}
        </div>
      ) : (
        <div className="bdt-panel rounded-lg overflow-hidden">
          {/* Mobile stacked history cards */}
          <div className="md:hidden divide-y bdt-border">
            {filtered.map((item) => {
              const isCurrent = item.id === activeBulletinId;
              return (
                <div key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold break-all">
                        {item.bulletinNumber}
                      </div>
                      <div className="text-xs bdt-text-muted font-mono tabular-nums mt-0.5">
                        {item.date} · {item.plate || 'Sem placa'}
                        {item.model ? ` · ${item.model}` : ''}
                      </div>
                    </div>
                    <div className="text-xs font-medium shrink-0">
                      {item.status === 'finalizado' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Finalizado</span>
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300">Rascunho</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bdt-panel-subtle rounded-md p-2.5">
                    <div>
                      <span className="block text-[11px] bdt-text-muted">Condutor</span>
                      <span className="font-medium">{item.driverName || 'Não informado'}</span>
                      {item.updatedByName && (
                        <span className="block text-[11px] bdt-text-muted">
                          Alt.: {item.updatedByName}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[11px] bdt-text-muted">Setor / KM</span>
                      <span className="font-mono tabular-nums">
                        {item.sector || '—'} · {item.currentKm} km
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectBulletin(item)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors ${
                        isCurrent ? 'bdt-btn-primary' : 'bdt-btn-secondary'
                      }`}
                    >
                      <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>{isCurrent ? 'Aberto' : 'Abrir'}</span>
                    </button>

                    {canAccessReports && item.status === 'finalizado' && (
                      <button
                        type="button"
                        onClick={() => onEditFinalizedBulletin(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium rounded-md border border-amber-400/60 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 hover:opacity-90 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" />
                        <span>Editar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={openingReportId === item.id}
                      onClick={() => onOpenReport(item)}
                      className="bdt-btn-secondary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md disabled:opacity-50 transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>{openingReportId === item.id ? 'Abrindo...' : 'Imprimir'}</span>
                    </button>

                    {item.status !== 'finalizado' && (
                      <button
                        type="button"
                        onClick={() => onDeleteBulletin(item.id)}
                        aria-label="Excluir rascunho"
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-md hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bdt-panel-subtle border-x-0 border-t-0 text-xs font-semibold bdt-text-secondary">
                  <th className="py-3 px-4">Nº Boletim</th>
                  <th className="py-3 px-3">Data</th>
                  <th className="py-3 px-3">Placa / Veículo</th>
                  <th className="py-3 px-3">Condutor</th>
                  <th className="py-3 px-3">Setor</th>
                  <th className="py-3 px-3 text-right">KM</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y bdt-border text-sm">
                {filtered.map((item) => {
                  const isCurrent = item.id === activeBulletinId;
                  return (
                    <tr key={item.id}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold">
                        {item.bulletinNumber}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs bdt-text-muted tabular-nums">
                        {item.date}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span className="font-mono font-semibold">{item.plate || 'Sem placa'}</span>
                        {item.model ? ` · ${item.model}` : ''}
                      </td>
                      <td className="py-3 px-3 text-xs bdt-text-secondary">
                        <div>{item.driverName || 'Não informado'}</div>
                        {item.updatedByName && (
                          <div className="text-[11px] bdt-text-muted">
                            Alt.: {item.updatedByName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs bdt-text-muted">
                        {item.sector || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs bdt-text-secondary tabular-nums text-right">
                        {item.currentKm}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        {item.status === 'finalizado' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Finalizado</span>
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-300">Rascunho</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectBulletin(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                              isCurrent ? 'bdt-btn-primary border-transparent' : 'bdt-btn-secondary'
                            }`}
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>{isCurrent ? 'Aberto' : 'Abrir'}</span>
                          </button>

                          {canAccessReports && item.status === 'finalizado' && (
                            <button
                              type="button"
                              onClick={() => onEditFinalizedBulletin(item)}
                              title="Editar boletim finalizado com registro de auditoria"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-amber-400/60 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 hover:opacity-90 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={openingReportId === item.id}
                            onClick={() => onOpenReport(item)}
                            title="Exibir relatório BDT para imprimir ou salvar localmente"
                            className="bdt-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded disabled:opacity-50 transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>
                              {openingReportId === item.id ? 'Abrindo...' : 'Imprimir BDT'}
                            </span>
                          </button>

                          {item.status !== 'finalizado' && (
                            <button
                              type="button"
                              onClick={() => onDeleteBulletin(item.id)}
                              aria-label="Excluir rascunho"
                              className="p-1.5 bdt-text-muted hover:text-red-700 dark:hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
