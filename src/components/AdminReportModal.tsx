import React, { useState } from 'react';
import { Download, FileSpreadsheet, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AdminReportResponse, BulletinTrip, TrafficBulletin } from '../types';

function PdfFileIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <text
        x="12"
        y="16.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="6.5"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        PDF
      </text>
    </svg>
  );
}

interface AdminReportModalProps {
  report: AdminReportResponse;
  onClose: () => void;
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatReleaseLabel(status: TrafficBulletin['fleetReleased']): string {
  if (status === 'liberado') return 'Liberado';
  if (status === 'nao_liberado') return 'Não Liberado';
  return 'Pendente';
}

function formatSeverityLabel(sev: BulletinTrip['roadConditionSeverity']): string {
  if (sev === 'livre') return 'Livre';
  if (sev === 'moderado') return 'Moderado';
  if (sev === 'critico') return 'Crítico';
  return 'Não verificado';
}

function describeActiveFilters(report: AdminReportResponse): string {
  const parts: string[] = [];
  if (report.filters.plate) parts.push(`Placa: ${report.filters.plate}`);
  if (report.filters.startDate || report.filters.endDate) {
    parts.push(
      `Período: ${report.filters.startDate || 'Início'} até ${report.filters.endDate || 'Hoje'}`
    );
  }
  if (report.filters.driverName) parts.push(`Motorista: ${report.filters.driverName}`);
  if (report.filters.status !== 'all') {
    parts.push(`Status: ${report.filters.status === 'finalizado' ? 'Finalizados' : 'Rascunhos'}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Todos os registros (sem restrição de filtro)';
}

function buildStandaloneAdminHtml(
  report: AdminReportResponse,
  includeDetails: boolean
): string {
  const rowsHtml =
    report.items.length === 0
      ? `<tr><td colspan="11" style="text-align:center;color:#64748b;padding:18px;">Nenhum boletim encontrado para os filtros aplicados.</td></tr>`
      : report.items
          .map(
            ({ bulletin, trips, distanceKm, damageCount }) => `
        <tr>
          <td style="font-family:monospace;font-weight:700;">${escapeHtml(bulletin.bulletinNumber)}</td>
          <td style="font-family:monospace;">${escapeHtml(bulletin.date)}</td>
          <td><strong style="font-family:monospace;">${escapeHtml(bulletin.plate || '—')}</strong>${
              bulletin.model ? ` · ${escapeHtml(bulletin.model)}` : ''
            }</td>
          <td>${escapeHtml(bulletin.driverName || '—')}</td>
          <td>${escapeHtml(bulletin.sector || '—')}</td>
          <td style="font-family:monospace;text-align:right;">${escapeHtml(bulletin.currentKm)}</td>
          <td style="font-family:monospace;text-align:center;">${escapeHtml(bulletin.fuelInitial)}% → ${escapeHtml(bulletin.fuelFinal)}%</td>
          <td style="font-family:monospace;text-align:right;">${escapeHtml(trips.length)} (${escapeHtml(distanceKm)} km)</td>
          <td style="font-family:monospace;text-align:center;">${escapeHtml(damageCount)}</td>
          <td>${escapeHtml(formatReleaseLabel(bulletin.fleetReleased))}</td>
          <td>${escapeHtml(bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho')}</td>
        </tr>
      `
          )
          .join('');

  const detailsHtml = includeDetails
    ? report.items
        .map(({ bulletin, trips, distanceKm, damageCount }) => {
          const tripsRows =
            trips.length === 0
              ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:8px;">Sem deslocamentos registrados.</td></tr>`
              : trips
                  .map(
                    (t) => `
                  <tr>
                    <td>${escapeHtml(t.destination)}</td>
                    <td style="font-family:monospace;">${escapeHtml(t.serviceOrderNumber || '—')}</td>
                    <td style="font-family:monospace;">${escapeHtml(t.departureTime || '—')} (${escapeHtml(t.departureKm)} km)</td>
                    <td style="font-family:monospace;">${escapeHtml(t.arrivalTime || '—')} (${escapeHtml(t.arrivalKm)} km)</td>
                    <td>${escapeHtml(t.serviceExecuted || '—')}</td>
                    <td>${escapeHtml(formatSeverityLabel(t.roadConditionSeverity))}</td>
                  </tr>
                `
                  )
                  .join('');

          return `
            <div style="margin-top:16px;border:1px solid #cbd5e1;padding:10px;break-inside:avoid;">
              <div style="display:flex;justify-content:space-between;border-bottom:1px solid #cbd5e1;padding-bottom:6px;margin-bottom:8px;">
                <div><strong>${escapeHtml(bulletin.bulletinNumber)}</strong> · ${escapeHtml(bulletin.date)} · ${escapeHtml(bulletin.plate || 'Sem placa')} · ${escapeHtml(bulletin.driverName || '—')}</div>
                <div style="font-family:monospace;">Setor: ${escapeHtml(bulletin.sector || '—')} · ${escapeHtml(distanceKm)} km · Avarias: ${escapeHtml(damageCount)}</div>
              </div>
              <table>
                <thead>
                  <tr><th>Destino</th><th>Nº O.S.</th><th>Partida</th><th>Chegada</th><th>Serviço Executado</th><th>Via</th></tr>
                </thead>
                <tbody>${tripsRows}</tbody>
              </table>
              ${
                bulletin.observations || bulletin.additionalObservations
                  ? `<div style="font-size:11px;margin-top:6px;color:#334155;"><strong>Observações:</strong> ${escapeHtml(
                      [bulletin.observations, bulletin.additionalObservations]
                        .filter(Boolean)
                        .join(' | ')
                    )}</div>`
                  : ''
              }
            </div>
          `;
        })
        .join('')
    : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório Consolidado de BDTs</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { font-size: 16px; margin: 0; color: #0B3B66; }
    h2 { font-size: 13px; margin: 16px 0 8px; color: #0B3B66; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; font-size: 11px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
    .box { border: 1px solid #cbd5e1; padding: 8px 10px; }
    .label { font-size: 10px; color: #475569; display: block; }
    .val { font-weight: 700; font-size: 14px; font-family: monospace; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0B3B66;padding-bottom:8px;">
    <div>
      <h1>RELATÓRIO CONSOLIDADO — BOLETINS DIÁRIOS DE TRÁFEGO</h1>
      <div style="font-size:11px;color:#475569;">IATR Gestão em Frotas · Emissão Administrativa</div>
    </div>
    <div style="text-align:right;font-family:monospace;font-size:11px;">
      <div>Emitido em: ${escapeHtml(new Date(report.generatedAt).toLocaleString('pt-BR'))}</div>
      <div>${escapeHtml(describeActiveFilters(report))}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="box"><span class="label">Boletins no Filtro</span><span class="val">${escapeHtml(report.summary.totalBulletins)}</span></div>
    <div class="box"><span class="label">Deslocamentos</span><span class="val">${escapeHtml(report.summary.totalTrips)}</span></div>
    <div class="box"><span class="label">Distância Total</span><span class="val">${escapeHtml(report.summary.totalDistanceKm)} km</span></div>
    <div class="box"><span class="label">Avarias Registradas</span><span class="val">${escapeHtml(report.summary.totalDamages)}</span></div>
  </div>

  <h2>Relação de Boletins Filtrados</h2>
  <table>
    <thead>
      <tr>
        <th>BDT Nº</th><th>Data</th><th>Placa / Veículo</th><th>Motorista</th><th>Setor</th><th>KM Atual</th><th>Combustível</th><th>Desloc. (KM)</th><th>Avarias</th><th>Liberação</th><th>Status</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  ${includeDetails && report.items.length > 0 ? `<h2>Detalhamento de Deslocamentos e Observações</h2>${detailsHtml}` : ''}
</body>
</html>`;
}

function buildCsvReport(report: AdminReportResponse): string {
  const headers = [
    'BDT Nº',
    'Data',
    'Placa',
    'Modelo',
    'Motorista / Condutor',
    'Setor',
    'KM Atual',
    'Combustível Inicial (%)',
    'Combustível Final (%)',
    'Abastecido (L)',
    'Qtd Deslocamentos',
    'Distância Percorrida (km)',
    'Avarias',
    'Uso da Frota',
    'Status',
    'Observações',
  ];

  const lines = [headers.map(escapeCsvCell).join(';')];
  for (const { bulletin, trips, distanceKm, damageCount } of report.items) {
    lines.push(
      [
        bulletin.bulletinNumber,
        bulletin.date,
        bulletin.plate,
        bulletin.model,
        bulletin.driverName,
        bulletin.sector,
        bulletin.currentKm,
        bulletin.fuelInitial,
        bulletin.fuelFinal,
        bulletin.refueled ? bulletin.refueledLiters : 0,
        trips.length,
        distanceKm,
        damageCount,
        formatReleaseLabel(bulletin.fleetReleased),
        bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho',
        [bulletin.observations, bulletin.additionalObservations].filter(Boolean).join(' | '),
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return typeof withTable.lastAutoTable?.finalY === 'number'
    ? withTable.lastAutoTable.finalY
    : fallbackY;
}

function downloadFilteredReportPdf(
  report: AdminReportResponse,
  includeDetails: boolean,
  fileStamp: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  doc.setTextColor(11, 59, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('RELATÓRIO CONSOLIDADO — BOLETINS DIÁRIOS DE TRÁFEGO', margin, 15);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('IATR Gestão em Frotas · Relatório Filtrado do Sistema', margin, 20);
  doc.text(
    `Emitido em: ${new Date(report.generatedAt).toLocaleString('pt-BR')}`,
    pageWidth - margin,
    15,
    { align: 'right' }
  );

  const filterText = doc.splitTextToSize(
    `Filtros: ${describeActiveFilters(report)}`,
    pageWidth - margin * 2
  );
  doc.text(filterText, margin, 25);

  const headerBottomY = 26 + filterText.length * 4;
  doc.setDrawColor(11, 59, 102);
  doc.setLineWidth(0.6);
  doc.line(margin, headerBottomY, pageWidth - margin, headerBottomY);

  const summaryY = headerBottomY + 6;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    `Boletins: ${report.summary.totalBulletins} (${report.summary.finalizedCount} fin. / ${report.summary.draftCount} rasc.)   ·   Deslocamentos: ${report.summary.totalTrips}   ·   Distância Total: ${report.summary.totalDistanceKm} km   ·   Avarias: ${report.summary.totalDamages}   ·   Liberação: ${report.summary.releasedCount} lib. / ${report.summary.notReleasedCount} bloq. / ${report.summary.pendingReleaseCount} pend.`,
    margin,
    summaryY
  );

  const consolidatedBody =
    report.items.length === 0
      ? [['Nenhum boletim encontrado para os filtros aplicados.', '', '', '', '', '', '', '', '', '', '']]
      : report.items.map(({ bulletin, trips, distanceKm, damageCount }) => [
          bulletin.bulletinNumber,
          bulletin.date,
          `${bulletin.plate || '—'}${bulletin.model ? ` · ${bulletin.model}` : ''}`,
          bulletin.driverName || '—',
          bulletin.sector || '—',
          String(bulletin.currentKm),
          `${bulletin.fuelInitial}%-${bulletin.fuelFinal}%`,
          `${trips.length} (${distanceKm} km)`,
          String(damageCount),
          formatReleaseLabel(bulletin.fleetReleased),
          bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho',
        ]);

  autoTable(doc, {
    startY: summaryY + 4,
    margin: { left: margin, right: margin },
    head: [
      [
        'BDT Nº',
        'Data',
        'Placa / Veículo',
        'Motorista',
        'Setor',
        'KM Atual',
        'Comb.',
        'Desloc. / KM',
        'Avarias',
        'Liberação',
        'Status',
      ],
    ],
    body: consolidatedBody,
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [11, 59, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'center' },
      7: { halign: 'right' },
      8: { halign: 'center' },
    },
  });

  if (includeDetails && report.items.length > 0) {
    let cursorY = getLastTableY(doc, summaryY + 20) + 8;

    for (const { bulletin, trips, distanceKm, damageCount } of report.items) {
      if (cursorY > pageHeight - 36) {
        doc.addPage();
        cursorY = 16;
      }

      doc.setTextColor(11, 59, 102);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(
        `${bulletin.bulletinNumber} · ${bulletin.date} · ${bulletin.plate || 'Sem placa'} · ${bulletin.driverName || '—'} · Setor: ${bulletin.sector || '—'} · ${distanceKm} km · ${damageCount} avaria(s)`,
        margin,
        cursorY
      );

      const tripRows =
        trips.length === 0
          ? [['Sem deslocamentos registrados neste boletim.', '—', '—', '—', '—', '—']]
          : trips.map((t) => [
              t.destination,
              t.serviceOrderNumber || '—',
              `${t.departureTime || '—'} (${t.departureKm} km)`,
              `${t.arrivalTime || '—'} (${t.arrivalKm} km)`,
              t.serviceExecuted || '—',
              formatSeverityLabel(t.roadConditionSeverity),
            ]);

      autoTable(doc, {
        startY: cursorY + 2.5,
        margin: { left: margin, right: margin },
        head: [['Destino', 'Nº O.S.', 'Partida', 'Chegada', 'Serviço Executado', 'Via']],
        body: tripRows,
        styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [30, 41, 59] },
        headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontStyle: 'bold' },
      });

      cursorY = getLastTableY(doc, cursorY + 14) + 3;

      const obsText = [bulletin.observations, bulletin.additionalObservations]
        .filter(Boolean)
        .join(' | ');
      if (obsText) {
        const obsLines = doc.splitTextToSize(`Observações: ${obsText}`, pageWidth - margin * 2);
        if (cursorY + obsLines.length * 4 > pageHeight - 12) {
          doc.addPage();
          cursorY = 16;
        }
        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(obsLines, margin, cursorY + 1);
        cursorY += obsLines.length * 4 + 3;
      } else {
        cursorY += 4;
      }
    }
  }

  doc.save(`relatorio_bdt_${fileStamp}.pdf`);
}

export function AdminReportModal({ report, onClose }: AdminReportModalProps) {
  const [includeDetails, setIncludeDetails] = useState(true);

  const triggerDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const fileStamp = new Date().toISOString().slice(0, 10);

  const handleSaveHtml = () => {
    const html = buildStandaloneAdminHtml(report, includeDetails);
    triggerDownload(html, `relatorio_bdt_${fileStamp}.html`, 'text/html;charset=utf-8');
  };

  const handleSaveCsv = () => {
    const csv = buildCsvReport(report);
    triggerDownload(csv, `relatorio_bdt_${fileStamp}.csv`, 'text/csv;charset=utf-8');
  };

  const handleSavePdf = () => {
    downloadFilteredReportPdf(report, includeDetails, fileStamp);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Pré-visualização do Relatório Consolidado de BDTs"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-0 print:rounded-none">
        {/* Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Pré-visualização do Relatório Filtrado
            </h2>
            <p className="text-xs text-slate-500">{describeActiveFilters(report)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 mr-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDetails}
                onChange={(e) => setIncludeDetails(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Incluir deslocamentos</span>
            </label>

            <button
              type="button"
              onClick={handleSaveCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar (.csv)</span>
            </button>

            <button
              type="button"
              onClick={handleSaveHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Salvar (.html)</span>
            </button>

            <button
              type="button"
              onClick={handleSavePdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] transition-colors whitespace-nowrap"
            >
              <PdfFileIcon className="w-4 h-4 shrink-0" />
              <span>Salvar / PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar pré-visualização"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Report Preview Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 print:overflow-visible print:p-0">
          {/* Institutional Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0B3B66] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#0B3B66]">
                RELATÓRIO CONSOLIDADO DE BOLETINS DIÁRIOS DE TRÁFEGO
              </h3>
              <p className="text-xs text-slate-600">
                IATR Gestão em Frotas · Consulta Administrativa Indexada
              </p>
            </div>
            <div className="text-right font-mono text-xs text-slate-700 tabular-nums">
              <div>Emissão: {new Date(report.generatedAt).toLocaleString('pt-BR')}</div>
              <div>Total encontrado: {report.summary.totalBulletins} BDT(s)</div>
            </div>
          </div>

          {/* Active Filters Recap */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="border border-slate-200 p-2.5 rounded">
              <span className="block text-slate-500">Placa</span>
              <span className="font-mono font-semibold text-slate-900">
                {report.filters.plate || 'Todas'}
              </span>
            </div>
            <div className="border border-slate-200 p-2.5 rounded">
              <span className="block text-slate-500">Data Inicial</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {report.filters.startDate || '—'}
              </span>
            </div>
            <div className="border border-slate-200 p-2.5 rounded">
              <span className="block text-slate-500">Data Final</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {report.filters.endDate || '—'}
              </span>
            </div>
            <div className="border border-slate-200 p-2.5 rounded">
              <span className="block text-slate-500">Motorista</span>
              <span className="font-semibold text-slate-900">
                {report.filters.driverName || 'Todos'}
              </span>
            </div>
            <div className="border border-slate-200 p-2.5 rounded">
              <span className="block text-slate-500">Status</span>
              <span className="font-semibold text-slate-900">
                {report.filters.status === 'all'
                  ? 'Todos'
                  : report.filters.status === 'finalizado'
                  ? 'Finalizados'
                  : 'Rascunhos'}
              </span>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="border border-slate-200 bg-slate-50/70 p-3 rounded">
              <span className="block text-slate-500">Boletins no Filtro</span>
              <span className="mt-0.5 block text-lg font-bold font-mono tabular-nums text-slate-900">
                {report.summary.totalBulletins}
              </span>
              <span className="text-slate-600 font-mono tabular-nums">
                {report.summary.finalizedCount} finalizados · {report.summary.draftCount} rascunhos
              </span>
            </div>
            <div className="border border-slate-200 bg-slate-50/70 p-3 rounded">
              <span className="block text-slate-500">Deslocamentos Registrados</span>
              <span className="mt-0.5 block text-lg font-bold font-mono tabular-nums text-slate-900">
                {report.summary.totalTrips}
              </span>
              <span className="text-slate-600">Trechos operacionais no período</span>
            </div>
            <div className="border border-slate-200 bg-slate-50/70 p-3 rounded">
              <span className="block text-slate-500">Distância Total Apurada</span>
              <span className="mt-0.5 block text-lg font-bold font-mono tabular-nums text-slate-900">
                {report.summary.totalDistanceKm} km
              </span>
              <span className="text-slate-600">Soma dos trajetos registrados</span>
            </div>
            <div className="border border-slate-200 bg-slate-50/70 p-3 rounded">
              <span className="block text-slate-500">Avarias / Liberação da Frota</span>
              <span className="mt-0.5 block text-lg font-bold font-mono tabular-nums text-slate-900">
                {report.summary.totalDamages} avaria(s)
              </span>
              <span className="text-slate-600 font-mono tabular-nums">
                {report.summary.releasedCount} lib. · {report.summary.notReleasedCount} bloq. ·{' '}
                {report.summary.pendingReleaseCount} pend.
              </span>
            </div>
          </div>

          {/* Main Consolidated Table */}
          {report.items.length === 0 ? (
            <div className="border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
              Nenhum Boletim Diário de Tráfego encontrado para os critérios informados.
            </div>
          ) : (
            <div className="border border-slate-300 rounded overflow-hidden">
              <div className="bg-[#0B3B66] text-white px-3 py-2 text-xs font-semibold">
                Relação Consolidada de Boletins
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs text-left">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 font-semibold">
                      <th className="py-2 px-3">BDT Nº</th>
                      <th className="py-2 px-2.5">Data</th>
                      <th className="py-2 px-2.5">Placa / Veículo</th>
                      <th className="py-2 px-2.5">Motorista</th>
                      <th className="py-2 px-2.5">Setor</th>
                      <th className="py-2 px-2.5 text-right">KM Atual</th>
                      <th className="py-2 px-2.5 text-center">Comb.</th>
                      <th className="py-2 px-2.5 text-right">Desloc. / KM</th>
                      <th className="py-2 px-2.5 text-center">Avarias</th>
                      <th className="py-2 px-2.5">Liberação</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.items.map(({ bulletin, trips, distanceKm, damageCount }) => (
                      <tr key={bulletin.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {bulletin.bulletinNumber}
                        </td>
                        <td className="py-2 px-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {bulletin.date}
                        </td>
                        <td className="py-2 px-2.5 text-slate-800">
                          <span className="font-mono font-semibold">
                            {bulletin.plate || '—'}
                          </span>
                          {bulletin.model ? ` · ${bulletin.model}` : ''}
                        </td>
                        <td className="py-2 px-2.5 text-slate-800">
                          {bulletin.driverName || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                          {bulletin.sector || '—'}
                        </td>
                        <td className="py-2 px-2.5 font-mono tabular-nums text-right text-slate-800">
                          {bulletin.currentKm}
                        </td>
                        <td className="py-2 px-2.5 font-mono tabular-nums text-center text-slate-700 whitespace-nowrap">
                          {bulletin.fuelInitial}%→{bulletin.fuelFinal}%
                        </td>
                        <td className="py-2 px-2.5 font-mono tabular-nums text-right text-slate-800 whitespace-nowrap">
                          {trips.length} ({distanceKm} km)
                        </td>
                        <td
                          className={`py-2 px-2.5 font-mono tabular-nums text-center font-semibold ${
                            damageCount > 0 ? 'text-red-700' : 'text-slate-600'
                          }`}
                        >
                          {damageCount}
                        </td>
                        <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">
                          {formatReleaseLabel(bulletin.fleetReleased)}
                        </td>
                        <td className="py-2 px-3 font-medium whitespace-nowrap">
                          <span
                            className={
                              bulletin.status === 'finalizado'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }
                          >
                            {bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Detailed Trips & Observations per BDT */}
          {includeDetails && report.items.length > 0 && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-[#0B3B66] border-b border-slate-200 pb-1.5">
                Detalhamento por Boletim (Deslocamentos e Observações)
              </h4>

              {report.items.map(({ bulletin, trips, distanceKm, damageCount }) => (
                <div
                  key={bulletin.id}
                  className="border border-slate-300 rounded overflow-hidden break-inside-avoid"
                >
                  <div className="bg-slate-100 px-3 py-2 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono">{bulletin.bulletinNumber}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="font-mono tabular-nums">{bulletin.date}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="font-mono">{bulletin.plate || 'Sem placa'}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span>{bulletin.driverName || 'Condutor não informado'}</span>
                    </div>
                    <div className="font-mono text-slate-600 tabular-nums">
                      Setor: {bulletin.sector || '—'} · {trips.length} desloc. · {distanceKm} km ·{' '}
                      {damageCount} avaria(s)
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-1.5 px-3">Destino</th>
                          <th className="py-1.5 px-2.5">Nº O.S.</th>
                          <th className="py-1.5 px-2.5">Partida</th>
                          <th className="py-1.5 px-2.5">Chegada</th>
                          <th className="py-1.5 px-2.5">Serviço Executado</th>
                          <th className="py-1.5 px-3">Via</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {trips.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-3 px-3 text-center text-slate-500">
                              Nenhum deslocamento registrado neste boletim.
                            </td>
                          </tr>
                        ) : (
                          trips.map((t) => (
                            <tr key={t.id}>
                              <td className="py-1.5 px-3 text-slate-900">{t.destination}</td>
                              <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                {t.serviceOrderNumber || '—'}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {t.departureTime || '—'} ({t.departureKm} km)
                              </td>
                              <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {t.arrivalTime || '—'} ({t.arrivalKm} km)
                              </td>
                              <td className="py-1.5 px-2.5 text-slate-700">
                                {t.serviceExecuted || '—'}
                              </td>
                              <td className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                                {formatSeverityLabel(t.roadConditionSeverity)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {(bulletin.observations || bulletin.additionalObservations) && (
                    <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-700">
                      <span className="font-semibold text-slate-800">Observações: </span>
                      {[bulletin.observations, bulletin.additionalObservations]
                        .filter(Boolean)
                        .join(' | ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
