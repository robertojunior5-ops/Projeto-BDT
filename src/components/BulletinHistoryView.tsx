import React, { useState } from 'react';
import { FileText, FolderOpen, Lock, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import type { TrafficBulletin } from '../types';

interface BulletinHistoryViewProps {
  bulletins: TrafficBulletin[];
  activeBulletinId: string;
  loading: boolean;
  openingReportId?: string | null;
  onSelectBulletin: (bulletin: TrafficBulletin) => void;
  onOpenReport: (bulletin: TrafficBulletin) => void;
  onCreateNew: () => void;
  onDeleteBulletin: (bulletinId: string) => Promise<void>;
}

export function BulletinHistoryView({
  bulletins,
  activeBulletinId,
  loading,
  openingReportId,
  onSelectBulletin,
  onOpenReport,
  onCreateNew,
  onDeleteBulletin,
}: BulletinHistoryViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'rascunho' | 'finalizado'>('all');
  const [showPdfModal, setShowPdfModal] = useState(false);

  const filtered = bulletins.filter((b) => {
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.bulletinNumber.toLowerCase().includes(q) ||
      b.plate.toLowerCase().includes(q) ||
      b.driverName.toLowerCase().includes(q) ||
      b.model.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
            Histórico de Boletins Diários de Tráfego
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consulte boletins salvos, reabra rascunhos ou visualize o formulário BDT oficial de referência.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPdfModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>Ver Formulário Original (PDF)</span>
          </button>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Boletim</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por placa, motorista, modelo ou Nº BDT..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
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
                Preencha a inspeção veicular e salve seu primeiro boletim para visualizá-lo aqui.
              </p>
              <button
                type="button"
                onClick={onCreateNew}
                className="px-4 py-2 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] transition-colors"
              >
                Iniciar Novo Boletim
              </button>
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
                            {item.driverName || 'Não informado'}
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

      {/* Embedded Original PDF Reference Modal */}
      {showPdfModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Formulário Original BDT 2026"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                Documento de Referência — BDT 2026 (IATR Gestão em Frotas)
              </span>
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Fechar visualizador"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe
              src="/assets/aistudio/bdt_2026_completo_d8145699.pdf"
              title="Boletim Diário de Tráfego Original PDF"
              className="w-full flex-1 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
