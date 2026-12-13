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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
            Histórico de Boletins Diários de Tráfego
          </h1>
          <p className="mt-1 text-sm text-slate-600">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <FileBarChart2 className="w-4 h-4" />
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
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Placa</label>
            <input
              type="text"
              value={plateFilter}
              onChange={(e) => setPlateFilter(e.target.value.toUpperCase())}
              placeholder="Ex: ABC-1D23"
              className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Data Inicial</label>
            <input
              type="date"
              value={startDateFilter}
              onChange={(e) => setStartDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Data Final</label>
            <input
              type="date"
              value={endDateFilter}
              onChange={(e) => setEndDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nome do Motorista
            </label>
            <input
              type="text"
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              placeholder="Ex: Carlos Silva"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por Nº BDT, modelo ou setor..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-md bg-white hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start sm:self-auto">
            {(['all', 'rascunho', 'finalizado'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'Todos' : st === 'rascunho' ? 'Rascunhos' : 'Finalizados'}
              </button>
            ))}
          </div>
        </div>

        {hasInvalidDateRange && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
            A data inicial não pode ser maior que a data final.
          </div>
        )}

        {adminReportError && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
            {adminReportError}
          </div>
        )}
      </section>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="p-4 animate-pulse flex justify-between">
              <div className="space-y-2 w-64">
                <div className="h-4 bg-slate-200 rounded w-40" />
                <div className="h-3 bg-slate-100 rounded w-56" />
              </div>
              <div className="h-8 bg-slate-200 rounded w-24" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900">
            Nenhum Boletim Diário de Tráfego encontrado
          </p>
          <p className="text-xs text-slate-500">
            {hasActiveFilters
              ? 'Ajuste ou limpe os filtros de placa, período ou motorista para visualizar outros registros.'
              : 'Preencha a inspeção veicular ou acesse a aba Deslocamentos para iniciar um novo boletim.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors"
            >
              Limpar Filtros
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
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
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((item) => {
                  const isCurrent = item.id === activeBulletinId;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                        {item.bulletinNumber}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums">
                        {item.date}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-800">
                        <span className="font-mono font-semibold">{item.plate || 'Sem placa'}</span>
                        {item.model ? ` · ${item.model}` : ''}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">
                        <div>{item.driverName || 'Não informado'}</div>
                        {item.updatedByName && (
                          <div className="text-[11px] text-slate-500">
                            Alt.: {item.updatedByName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {item.sector || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums text-right">
                        {item.currentKm}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        {item.status === 'finalizado' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Finalizado</span>
                          </span>
                        ) : (
                          <span className="text-amber-700">Rascunho</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectBulletin(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                              isCurrent
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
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
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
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
                              className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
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
