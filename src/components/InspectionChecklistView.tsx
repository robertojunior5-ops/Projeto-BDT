import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Edit3, History, Printer, Save, X } from 'lucide-react';
import {
  CHECKLIST_SECTIONS,
  SECTOR_OPTIONS,
  TIRE_COLUMNS,
  TIRE_ROWS,
} from '../data/bdtSchema';
import { authFetch, formatRoleLabel } from '../lib/authClient';
import type {
  AuditLogEntry,
  CheckValue,
  FleetReleaseStatus,
  TrafficBulletin,
  UserRole,
  VehiclePhotoView,
} from '../types';
import { FuelGauge } from './FuelGauge';
import { ScreenBanner } from './ScreenBanner';
import { VehicleDiagrams } from './VehicleDiagrams';

interface InspectionChecklistViewProps {
  bulletin: TrafficBulletin;
  userRole: UserRole;
  saving: boolean;
  saveFeedback: string | null;
  isSavedBulletin: boolean;
  isEditingFinalized: boolean;
  onToggleEditFinalized: (editing: boolean) => void;
  onChange: (updater: (prev: TrafficBulletin) => TrafficBulletin) => void;
  onSave: () => Promise<void>;
  onOpenReport: () => void;
}

function CheckButtonGroup({
  value,
  disabled,
  onSelect,
  label,
}: {
  value: CheckValue;
  disabled?: boolean;
  onSelect: (val: CheckValue) => void;
  label: string;
}) {
  const options: { key: CheckValue; text: string; activeClass: string }[] = [
    {
      key: 'S',
      text: 'S',
      activeClass: 'bg-emerald-700 text-white border-emerald-700',
    },
    {
      key: 'N',
      text: 'N',
      activeClass: 'bg-amber-600 text-white border-amber-600',
    },
    {
      key: 'A',
      text: 'A',
      activeClass: 'bg-red-700 text-white border-red-700',
    },
  ];

  return (
    <div className="inline-flex items-center gap-1.5 sm:gap-1 shrink-0" role="group" aria-label={label}>
      {options.map((opt) => {
        const isActive = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(isActive ? '' : opt.key)}
            className={`min-w-[44px] min-h-[44px] sm:min-w-[30px] sm:min-h-[30px] sm:w-7 sm:h-7 text-xs font-mono font-semibold rounded border transition-colors ${
              isActive
                ? opt.activeClass
                : 'bdt-btn-secondary'
            } disabled:opacity-50`}
          >
            {opt.text}
          </button>
        );
      })}
    </div>
  );
}

export function InspectionChecklistView({
  bulletin,
  userRole,
  saving,
  saveFeedback,
  isSavedBulletin,
  isEditingFinalized,
  onToggleEditFinalized,
  onChange,
  onSave,
  onOpenReport,
}: InspectionChecklistViewProps) {
  const isFinalized = bulletin.status === 'finalizado';
  const canApproveFleet = userRole === 'admin' || userRole === 'gestor';
  const isLocked = isFinalized && !(canApproveFleet && isEditingFinalized);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);

  useEffect(() => {
    setAuditLogs([]);
    setShowAuditLogs(false);
  }, [bulletin.id]);

  const handleToggleAuditLogs = async () => {
    if (showAuditLogs) {
      setShowAuditLogs(false);
      return;
    }
    setShowAuditLogs(true);
    if (!isSavedBulletin) return;
    setLoadingAudit(true);
    try {
      const resp = await authFetch(`/api/bulletins/${encodeURIComponent(bulletin.id)}/audit`);
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && Array.isArray(data?.logs)) {
        setAuditLogs(data.logs);
      }
    } finally {
      setLoadingAudit(false);
    }
  };

  const setField = <K extends keyof TrafficBulletin>(key: K, val: TrafficBulletin[K]) => {
    onChange((prev) => ({ ...prev, [key]: val }));
  };

  const setTireCheck = (rowId: string, colKey: string, val: CheckValue) => {
    const key = `${rowId}_${colKey}`;
    onChange((prev) => ({
      ...prev,
      tires: { ...prev.tires, [key]: val },
    }));
  };

  const setChecklistItem = (itemId: string, val: CheckValue) => {
    onChange((prev) => ({
      ...prev,
      checklist: { ...prev.checklist, [itemId]: val },
    }));
  };

  const setVehiclePhoto = (view: VehiclePhotoView, dataUrl: string) => {
    onChange((prev) => ({
      ...prev,
      vehiclePhotos: {
        frente: prev.vehiclePhotos?.frente || '',
        lateralEsquerda: prev.vehiclePhotos?.lateralEsquerda || '',
        lateralDireita: prev.vehiclePhotos?.lateralDireita || '',
        traseira: prev.vehiclePhotos?.traseira || '',
        [view]: dataUrl,
      },
    }));
  };

  const markSectionAllOk = (sectionId: string) => {
    const section = CHECKLIST_SECTIONS.find((s) => s.id === sectionId);
    if (!section) return;
    onChange((prev) => {
      const next = { ...prev.checklist };
      for (const item of section.items) {
        next[item.id] = 'S';
      }
      return { ...prev, checklist: next };
    });
  };

  const totalItems = CHECKLIST_SECTIONS.reduce((acc, s) => acc + s.items.length, 0);
  const checkedCount = Object.values(bulletin.checklist).filter((v) => v !== '').length;
  const totalTireItems = TIRE_ROWS.length * TIRE_COLUMNS.length;
  const checkedTireCount = TIRE_ROWS.reduce(
    (acc, row) =>
      acc + TIRE_COLUMNS.filter((column) => Boolean(bulletin.tires[`${row.id}_${column.key}`])).length,
    0
  );
  const inspectionCompleteLocally =
    checkedCount >= totalItems && checkedTireCount >= totalTireItems;
  // Alerta registrado no boletim: some somente após preencher tudo E salvar
  // (inspectionDone é gravado no banco pelo servidor nesse momento).
  const showInspectionAlert = !bulletin.inspectionDone;
  const damagedCount =
    Object.values(bulletin.checklist).filter((v) => v === 'A').length +
    Object.values(bulletin.tires).filter((v) => v === 'A').length;

  return (
    <div className="space-y-6">
      <ScreenBanner
        image="/images/inspecao-frota.webp"
        alt="Inspetor conferindo veículo da frota com tablet"
        eyebrow="Inspeção Veicular"
        title="Check List de Inspeção"
        subtitle="Confira cada item antes de liberar o veículo para a rua."
      />
      {/* Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <div className="text-xs font-medium bdt-text-muted">
            IATR Gestão em Frotas · Uso Diário – Segurança e Conservação ·{' '}
            {isSavedBulletin ? 'Boletim Salvo' : 'Em Preenchimento'}
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-balance">
            Check List de Inspeção Veicular
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bdt-text-secondary font-mono tabular-nums">
            <span>Progresso: {checkedCount}/{totalItems} itens</span>
            <span aria-hidden="true">·</span>
            <span className={damagedCount > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : ''}>
              Avarias (A): {damagedCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Status:{' '}
              {isFinalized
                ? isEditingFinalized && canApproveFleet
                  ? 'Finalizado (Em Edição Autorizada)'
                  : 'Finalizado e Bloqueado'
                : 'Em Preenchimento'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenReport}
            className="bdt-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Imprimir BDT</span>
          </button>

          {isFinalized && canApproveFleet && !isEditingFinalized && (
            <button
              type="button"
              onClick={() => onToggleEditFinalized(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700 transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4 shrink-0" />
              <span>Editar BDT Finalizado</span>
            </button>
          )}

          {isFinalized && canApproveFleet && isEditingFinalized && (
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
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="bdt-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md disabled:opacity-60 transition-colors whitespace-nowrap col-span-2 sm:col-span-1"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {saving
                  ? 'Salvando...'
                  : isFinalized
                  ? 'Salvar Alterações'
                  : 'Salvar Boletim'}
              </span>
            </button>
          )}
        </div>
      </div>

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
                  : `Este alerta fica registrado neste boletim até a inspeção ser preenchida e salva. Progresso: ${checkedCount + checkedTireCount}/${totalItems + totalTireItems} itens.`}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="inspection-plate" className="block text-xs font-semibold bdt-text-secondary mb-1">
                Placa do veículo
              </label>
              <input
                id="inspection-plate"
                type="text"
                value={bulletin.plate}
                disabled={isLocked}
                onChange={(e) => setField('plate', e.target.value.toUpperCase())}
                placeholder="ABC-1D23"
                className="w-full px-3 py-2 font-mono uppercase bdt-input rounded-md"
              />
            </div>
            <div>
              <label htmlFor="inspection-date" className="block text-xs font-semibold bdt-text-secondary mb-1">
                Data da inspeção
              </label>
              <input
                id="inspection-date"
                type="date"
                value={bulletin.date}
                disabled={isLocked}
                onChange={(e) => setField('date', e.target.value)}
                className="w-full px-3 py-2 font-mono bdt-input rounded-md"
              />
            </div>
          </div>
        </section>
      )}

      {saveFeedback && (
        <div className="bdt-panel-subtle px-4 py-3 rounded-md text-xs no-print">
          {saveFeedback}
        </div>
      )}

      {/* Vehicle & Driver Identification Grid */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4 pb-2 border-b bdt-border">
          Identificação do Veículo e Condutor
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Data</label>
            <input
              type="date"
              value={bulletin.date}
              disabled={isLocked}
              onChange={(e) => setField('date', e.target.value)}
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Check List Nº</label>
            <input
              type="text"
              value={bulletin.bulletinNumber}
              readOnly
              disabled
              className="w-full px-3 py-2 font-mono bdt-input rounded-md cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">KM Atual</label>
            <input
              type="number"
              min={0}
              value={bulletin.currentKm}
              disabled={isLocked}
              onChange={(e) => setField('currentKm', Number(e.target.value) || 0)}
              className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Placa</label>
            <input
              type="text"
              value={bulletin.plate}
              disabled={isLocked}
              onChange={(e) => setField('plate', e.target.value.toUpperCase())}
              placeholder="ABC-1D23"
              className="w-full px-3 py-2 font-mono uppercase bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Modelo</label>
            <input
              type="text"
              value={bulletin.model}
              disabled={isLocked}
              onChange={(e) => setField('model', e.target.value)}
              placeholder="Ex: Fiat Strada Endurance"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Cor</label>
            <input
              type="text"
              value={bulletin.color}
              disabled={isLocked}
              onChange={(e) => setField('color', e.target.value)}
              placeholder="Branco"
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Ano</label>
            <input
              type="text"
              value={bulletin.year}
              disabled={isLocked}
              onChange={(e) => setField('year', e.target.value)}
              placeholder="2025/2026"
              className="w-full px-3 py-2 font-mono bdt-input rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium bdt-text-secondary mb-1">Setor</label>
            <select
              value={bulletin.sector}
              disabled={isLocked}
              onChange={(e) => setField('sector', e.target.value)}
              className="w-full px-3 py-2 bdt-input rounded-md"
            >
              <option value="">Selecione o setor...</option>
              {SECTOR_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
              {bulletin.sector &&
                !(SECTOR_OPTIONS as readonly string[]).includes(bulletin.sector) && (
                  <option value={bulletin.sector}>{bulletin.sector}</option>
                )}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-medium bdt-text-secondary mb-1">
              Motorista / Condutor
            </label>
            <input
              type="text"
              value={bulletin.driverName}
              readOnly
              disabled
              className="w-full px-3 py-2 bdt-input rounded-md cursor-not-allowed"
            />
          </div>
        </div>
      </section>

      {/* Fuel Level & Refueling */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b bdt-border">
          <h2 className="text-sm font-semibold">Nível de Combustível</h2>
          <span className="text-xs bdt-text-muted">
            S - Sim, existente ou OK · N - Não existente · A - Avariado
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <FuelGauge
            label="Inicial"
            value={bulletin.fuelInitial}
            disabled={isLocked}
            onChange={(val) => setField('fuelInitial', val)}
          />
          <FuelGauge
            label="Final"
            value={bulletin.fuelFinal}
            disabled={isLocked}
            onChange={(val) => setField('fuelFinal', val)}
          />

          <div className="bdt-panel-subtle p-4 rounded-lg space-y-4">
            <div>
              <div className="text-xs font-semibold bdt-text-secondary mb-2">Foi abastecido?</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => setField('refueled', true)}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded border transition-colors min-h-[44px] sm:min-h-[36px] ${
                    bulletin.refueled
                      ? 'bdt-btn-primary border-transparent'
                      : 'bdt-btn-secondary'
                  }`}
                >
                  Sim
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setField('refueled', false);
                    setField('refueledLiters', 0);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded border transition-colors min-h-[44px] sm:min-h-[36px] ${
                    !bulletin.refueled
                      ? 'bdt-btn-primary border-transparent'
                      : 'bdt-btn-secondary'
                  }`}
                >
                  Não
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold bdt-text-secondary mb-1">
                Quantos litros foram colocados?
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked || !bulletin.refueled}
                  value={bulletin.refueledLiters}
                  onChange={(e) => setField('refueledLiters', Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums bdt-input rounded-md"
                />
                <span className="text-xs font-mono bdt-text-muted shrink-0">LITROS</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vehicle Perspectives Visual Guide & Photo Uploads */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Referência Visual de Lataria e Perímetro
          </h2>
          <span className="text-xs bdt-text-muted font-mono tabular-nums">
            {
              Object.values(bulletin.vehiclePhotos || {}).filter(
                (v) => typeof v === 'string' && v.length > 0
              ).length
            }
            /4 fotos anexadas
          </span>
        </div>
        <VehicleDiagrams
          photos={bulletin.vehiclePhotos}
          disabled={isLocked}
          onChangePhoto={setVehiclePhoto}
        />
      </section>

      {/* Tires / Wheels Matrix (Desktop Table + Mobile Stacked Cards) */}
      <section className="bdt-panel rounded-lg overflow-hidden">
        <div className="px-4 sm:px-5 py-3 bdt-section-header flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Pneus / Rodas</h2>
          <span className="text-xs opacity-80">D.E. · D.D. · T.E. · T.D. · Estepe</span>
        </div>

        {/* Mobile stacked tire cards */}
        <div className="md:hidden divide-y bdt-border">
          {TIRE_ROWS.map((row) => (
            <div key={row.id} className="p-4 space-y-3">
              <div className="text-sm font-semibold">{row.label}</div>
              <div className="grid grid-cols-1 gap-2.5">
                {TIRE_COLUMNS.map((col) => {
                  const val = bulletin.tires[`${row.id}_${col.key}`] || '';
                  return (
                    <div
                      key={col.key}
                      className="flex items-center justify-between gap-2 bdt-panel-subtle rounded-md px-3 py-2"
                    >
                      <span className="text-xs font-mono font-semibold bdt-text-secondary">
                        {col.label}
                      </span>
                      <CheckButtonGroup
                        value={val}
                        disabled={isLocked}
                        onSelect={(next) => setTireCheck(row.id, col.key, next)}
                        label={`${row.label} ${col.label}`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop matrix table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bdt-panel-subtle border-x-0 border-t-0 text-xs font-semibold bdt-text-secondary">
                <th className="py-2.5 px-4">Item de Pneu / Roda</th>
                {TIRE_COLUMNS.map((col) => (
                  <th key={col.key} className="py-2.5 px-3 text-center whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y bdt-border text-sm">
              {TIRE_ROWS.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                    {row.label}
                  </td>
                  {TIRE_COLUMNS.map((col) => {
                    const val = bulletin.tires[`${row.id}_${col.key}`] || '';
                    return (
                      <td key={col.key} className="py-2 px-3 text-center">
                        <CheckButtonGroup
                          value={val}
                          disabled={isLocked}
                          onSelect={(next) => setTireCheck(row.id, col.key, next)}
                          label={`${row.label} ${col.label}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 7 Checklist Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start">
        {CHECKLIST_SECTIONS.map((section) => (
          <section
            key={section.id}
            className={`bdt-panel rounded-lg overflow-hidden ${
              section.id === 'geral' ? 'lg:col-span-2' : ''
            }`}
          >
            <div className="px-4 py-3 bdt-section-header flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{section.title}</h2>
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => markSectionAllOk(section.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] sm:min-h-[30px] text-xs font-medium bg-white/15 hover:bg-white/25 rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Marcar todos S</span>
                </button>
              )}
            </div>

            <div
              className={
                section.id === 'geral'
                  ? 'grid grid-cols-1 md:grid-cols-2 md:gap-x-6 divide-y md:divide-y-0 bdt-border p-1 sm:p-2'
                  : 'divide-y bdt-border'
              }
            >
              {section.items.map((item) => {
                const val = bulletin.checklist[item.id] || '';
                return (
                  <div
                    key={item.id}
                    className="px-3 sm:px-4 py-3 sm:py-2.5 flex items-center justify-between gap-3 border-b bdt-border last:border-b-0"
                  >
                    <span className="text-xs sm:text-sm leading-snug">{item.label}</span>
                    <CheckButtonGroup
                      value={val}
                      disabled={isLocked}
                      onSelect={(next) => setChecklistItem(item.id, next)}
                      label={item.label}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Observations & Fleet Release Sign-off */}
      <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-5">
        <div>
          <label className="block text-xs font-semibold bdt-text-secondary mb-1.5">
            Observações / Avarias Encontradas
          </label>
          <textarea
            rows={3}
            disabled={isLocked}
            value={bulletin.observations}
            onChange={(e) => setField('observations', e.target.value)}
            placeholder="Descreva avarias, ruídos, pendências de manutenção ou observações registradas na inspeção..."
            className="w-full px-3 py-2 bdt-input rounded-md"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t bdt-border">
          <div>
            <label className="block text-xs font-semibold bdt-text-secondary mb-1.5">
              Assinatura do Gestor da Frota
            </label>
            <input
              type="text"
              disabled={isLocked || !canApproveFleet}
              value={bulletin.fleetManagerSignature}
              onChange={(e) => setField('fleetManagerSignature', e.target.value)}
              placeholder={
                canApproveFleet
                  ? 'Nome / matrícula do gestor'
                  : 'Preenchimento exclusivo do Gestor de Frota ou Administrador'
              }
              className="w-full px-3 py-2 bdt-input rounded-md"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold bdt-text-secondary">Uso da Frota</span>
              {!canApproveFleet && (
                <span className="text-xs bdt-text-muted">
                  Liberação restrita ao Gestor de Frota / Administrador
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { key: 'liberado', label: 'Liberado para Uso', cls: 'bg-emerald-700 text-white border-emerald-700' },
                  { key: 'nao_liberado', label: 'Não Liberado', cls: 'bg-red-700 text-white border-red-700' },
                  { key: 'pendente', label: 'Pendente', cls: 'bdt-btn-primary border-transparent' },
                ] as { key: FleetReleaseStatus; label: string; cls: string }[]
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={isLocked || !canApproveFleet}
                  onClick={() => setField('fleetReleased', opt.key)}
                  className={`px-3 py-2 min-h-[44px] sm:min-h-[36px] text-xs font-medium rounded border transition-colors whitespace-nowrap disabled:opacity-60 ${
                    bulletin.fleetReleased === opt.key
                      ? opt.cls
                      : 'bdt-btn-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {bulletin.fleetReleased === 'nao_liberado' && (
              <div>
                <label className="block text-xs font-medium bdt-text-secondary mb-1">
                  Motivo da não liberação
                </label>
                <input
                  type="text"
                  disabled={isLocked || !canApproveFleet}
                  value={bulletin.notReleasedReason}
                  onChange={(e) => setField('notReleasedReason', e.target.value)}
                  placeholder="Informe o motivo técnico ou documental"
                  className="w-full px-3 py-2 bdt-input rounded-md"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {isSavedBulletin && (
        <section className="bdt-panel rounded-lg p-4 sm:p-5 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs bdt-text-secondary space-y-0.5">
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Registro e Auditoria de Alterações
              </div>
              <div>
                Registrado por{' '}
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {bulletin.createdByName || bulletin.driverName || '—'}
                </span>
                {bulletin.updatedByName ? (
                  <>
                    {' · '}Última alteração por{' '}
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {bulletin.updatedByName}
                    </span>
                    {bulletin.updatedByRole
                      ? ` (${formatRoleLabel(bulletin.updatedByRole as UserRole)})`
                      : ''}
                  </>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleAuditLogs}
              className="bdt-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              <span>
                {showAuditLogs ? 'Ocultar Histórico' : 'Ver Histórico de Alterações'}
              </span>
            </button>
          </div>

          {showAuditLogs && (
            <div className="bdt-panel-subtle rounded-md overflow-hidden">
              {loadingAudit ? (
                <div className="p-4 text-xs bdt-text-muted">Carregando histórico...</div>
              ) : auditLogs.length === 0 ? (
                <div className="p-4 text-xs bdt-text-muted">
                  Nenhum registro de alteração encontrado para este boletim.
                </div>
              ) : (
                <>
                  {/* Mobile stacked audit logs */}
                  <div className="md:hidden divide-y bdt-border text-xs">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{log.actorName}</span>
                          <span className="font-mono tabular-nums bdt-text-muted">
                            {new Date(log.createdAt).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <div className="bdt-text-muted">
                          {formatRoleLabel(log.actorRole as UserRole)} · {log.actorEmail}
                        </div>
                        <div className="bdt-text-secondary">{log.details}</div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop audit table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b bdt-border bdt-text-secondary font-semibold">
                          <th className="py-2 px-3">Data / Hora</th>
                          <th className="py-2 px-3">Usuário</th>
                          <th className="py-2 px-3">Nível</th>
                          <th className="py-2 px-3">Detalhes da Alteração</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y bdt-border">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2 px-3 font-mono tabular-nums bdt-text-muted whitespace-nowrap">
                              {new Date(log.createdAt).toLocaleString('pt-BR')}
                            </td>
                            <td className="py-2 px-3">
                              <span className="font-medium">{log.actorName}</span>
                              <span className="bdt-text-muted"> ({log.actorEmail})</span>
                            </td>
                            <td className="py-2 px-3 bdt-text-secondary whitespace-nowrap">
                              {formatRoleLabel(log.actorRole as UserRole)}
                            </td>
                            <td className="py-2 px-3 bdt-text-secondary">{log.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
