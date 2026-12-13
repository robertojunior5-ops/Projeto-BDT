import React from 'react';
import { Download, FileJson, Printer, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CHECKLIST_SECTIONS,
  TIRE_COLUMNS,
  TIRE_ROWS,
  VEHICLE_PHOTO_VIEWS,
} from '../data/bdtSchema';
import type { BulletinTrip, TrafficBulletin } from '../types';

interface BdtReportModalProps {
  bulletin: TrafficBulletin;
  trips: BulletinTrip[];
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

function formatReleaseLabel(status: TrafficBulletin['fleetReleased']): string {
  if (status === 'liberado') return 'Liberado para Uso';
  if (status === 'nao_liberado') return 'Não Liberado';
  return 'Pendente';
}

function formatSeverityLabel(sev: BulletinTrip['roadConditionSeverity']): string {
  if (sev === 'livre') return 'Livre';
  if (sev === 'moderado') return 'Moderado';
  if (sev === 'critico') return 'Crítico';
  return 'Não verificado';
}

function buildStandaloneHtmlReport(bulletin: TrafficBulletin, trips: BulletinTrip[]): string {
  const tireRowsHtml = TIRE_ROWS.map((row) => {
    const cells = TIRE_COLUMNS.map((col) => {
      const val = bulletin.tires[`${row.id}_${col.key}`] || '—';
      return `<td style="text-align:center;font-family:monospace;font-weight:600;">${escapeHtml(val)}</td>`;
    }).join('');
    return `<tr><td>${escapeHtml(row.label)}</td>${cells}</tr>`;
  }).join('');

  const sectionsHtml = CHECKLIST_SECTIONS.map((sec) => {
    const rows = sec.items
      .map((item) => {
        const val = bulletin.checklist[item.id] || '—';
        return `<tr><td>${escapeHtml(item.label)}</td><td style="text-align:center;width:48px;font-family:monospace;font-weight:700;">${escapeHtml(val)}</td></tr>`;
      })
      .join('');
    return `
      <div style="margin-bottom:12px;break-inside:avoid;">
        <div style="background:#0B3B66;color:#fff;padding:5px 8px;font-size:11px;font-weight:700;">${escapeHtml(sec.title)}</div>
        <table>${rows}</table>
      </div>
    `;
  }).join('');

  const tripRowsHtml =
    trips.length === 0
      ? `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:16px;">Nenhum deslocamento registrado.</td></tr>`
      : trips
          .map(
            (t) => `
          <tr>
            <td>${escapeHtml(t.destination)}</td>
            <td style="font-family:monospace;">${escapeHtml(t.serviceOrderNumber || '—')}</td>
            <td style="font-family:monospace;">${escapeHtml(t.departureTime || '—')}</td>
            <td style="font-family:monospace;text-align:right;">${escapeHtml(t.departureKm)}</td>
            <td style="font-family:monospace;">${escapeHtml(t.arrivalTime || '—')}</td>
            <td style="font-family:monospace;text-align:right;">${escapeHtml(t.arrivalKm)}</td>
            <td>${escapeHtml(t.serviceExecuted || '—')}</td>
            <td style="font-family:monospace;">${escapeHtml(t.nextDepartureTime || '—')}</td>
            <td>${escapeHtml(formatSeverityLabel(t.roadConditionSeverity))}${
              t.roadConditionSummary ? ` — ${escapeHtml(t.roadConditionSummary)}` : ''
            }</td>
          </tr>
        `
          )
          .join('');

  const attachedPhotos = VEHICLE_PHOTO_VIEWS.map((view) => ({
    ...view,
    src: bulletin.vehiclePhotos?.[view.key] || '',
  })).filter((item) => item.src.length > 0);

  const photosHtml =
    attachedPhotos.length === 0
      ? ''
      : `
      <h2>Registro Fotográfico de Lataria e Perímetro</h2>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:12px;">
        ${attachedPhotos
          .map(
            (item) => `
          <div style="border:1px solid #cbd5e1;padding:6px;break-inside:avoid;">
            <div style="font-size:11px;font-weight:700;margin-bottom:4px;color:#0B3B66;">${escapeHtml(item.label)}</div>
            <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.label)}" style="width:100%;max-height:170px;object-fit:contain;background:#f8fafc;" />
          </div>
        `
          )
          .join('')}
      </div>`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório BDT - ${escapeHtml(bulletin.bulletinNumber)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { font-size: 16px; margin: 0; color: #0B3B66; }
    h2 { font-size: 13px; margin: 14px 0 6px; color: #0B3B66; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; font-size: 11px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0; }
    .box { border: 1px solid #cbd5e1; padding: 6px 8px; }
    .label { font-size: 10px; color: #475569; display: block; }
    .val { font-weight: 700; font-size: 12px; }
    .page-break { page-break-before: always; margin-top: 28px; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0B3B66;padding-bottom:8px;">
    <div>
      <h1>CHECK LIST DE INSPEÇÃO VEICULAR — USO DIÁRIO</h1>
      <div style="font-size:11px;color:#475569;">IATR Gestão em Frotas · Boletim Diário de Tráfego</div>
    </div>
    <div style="text-align:right;font-family:monospace;">
      <div><strong>BDT Nº:</strong> ${escapeHtml(bulletin.bulletinNumber)}</div>
      <div><strong>Data:</strong> ${escapeHtml(bulletin.date)} · <strong>Status:</strong> ${escapeHtml(bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho')}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box"><span class="label">Placa</span><span class="val">${escapeHtml(bulletin.plate || '—')}</span></div>
    <div class="box"><span class="label">Modelo</span><span class="val">${escapeHtml(bulletin.model || '—')}</span></div>
    <div class="box"><span class="label">Cor / Ano</span><span class="val">${escapeHtml(bulletin.color || '—')} / ${escapeHtml(bulletin.year || '—')}</span></div>
    <div class="box"><span class="label">KM Atual</span><span class="val">${escapeHtml(bulletin.currentKm)} km</span></div>
    <div class="box" style="grid-column:span 2;"><span class="label">Motorista / Condutor</span><span class="val">${escapeHtml(bulletin.driverName || '—')}</span></div>
    <div class="box"><span class="label">Setor</span><span class="val">${escapeHtml(bulletin.sector || '—')}</span></div>
    <div class="box"><span class="label">Combustível</span><span class="val">Ini: ${escapeHtml(bulletin.fuelInitial)}% · Fin: ${escapeHtml(bulletin.fuelFinal)}% (${bulletin.refueled ? `${escapeHtml(bulletin.refueledLiters)} L` : 'Sem abast.'})</span></div>
  </div>

  ${photosHtml}

  <h2>Pneus / Rodas (S = OK | N = Não existente | A = Avariado)</h2>
  <table>
    <thead><tr><th>Item</th><th>D.E.</th><th>D.D.</th><th>T.E.</th><th>T.D.</th><th>ESTEPE</th></tr></thead>
    <tbody>${tireRowsHtml}</tbody>
  </table>

  <div style="columns:2;column-gap:16px;">${sectionsHtml}</div>

  <div class="box" style="margin-top:8px;">
    <span class="label">Observações / Avarias Encontradas</span>
    <div>${escapeHtml(bulletin.observations || 'Nenhuma observação registrada.')}</div>
  </div>

  <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:8px;">
    <div class="box"><span class="label">Assinatura do Gestor da Frota</span><span class="val">${escapeHtml(bulletin.fleetManagerSignature || '—')}</span></div>
    <div class="box"><span class="label">Uso da Frota</span><span class="val">${escapeHtml(formatReleaseLabel(bulletin.fleetReleased))}${bulletin.fleetReleased === 'nao_liberado' && bulletin.notReleasedReason ? ` — ${escapeHtml(bulletin.notReleasedReason)}` : ''}</span></div>
  </div>

  <div class="page-break">
    <div style="border-bottom:2px solid #0B3B66;padding-bottom:6px;margin-bottom:10px;">
      <h1>REGISTRO DOS DESLOCAMENTOS DO DIA — ${escapeHtml(bulletin.bulletinNumber)}</h1>
    </div>

    <table>
      <thead>
        <tr>
          <th>Endereço Residência</th><th>Hora Saída</th><th>KM Saída</th><th>Chegada na Empresa</th><th>KM Chegada</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(bulletin.residenceAddress || '—')}</td>
          <td style="font-family:monospace;">${escapeHtml(bulletin.residenceDepartureTime || '—')}</td>
          <td style="font-family:monospace;">${escapeHtml(bulletin.residenceDepartureKm)}</td>
          <td style="font-family:monospace;">${escapeHtml(bulletin.companyArrivalTime || '—')}</td>
          <td style="font-family:monospace;">${escapeHtml(bulletin.companyArrivalKm)}</td>
        </tr>
      </tbody>
    </table>

    <table>
      <thead>
        <tr>
          <th>Destino</th><th>Nº O.S.</th><th>Saída</th><th>KM Partida</th><th>Chegada</th><th>KM Chegada</th><th>Serviço Executado</th><th>Hora Saída</th><th>Condição da Via</th>
        </tr>
      </thead>
      <tbody>${tripRowsHtml}</tbody>
    </table>

    <div class="grid" style="grid-template-columns:1fr 1fr;">
      <div class="box"><span class="label">Motorista / Condutor</span><span class="val">${escapeHtml(bulletin.driverSignature || bulletin.driverName || '—')}</span></div>
      <div class="box"><span class="label">Equipe</span><span class="val">${escapeHtml(bulletin.team || '—')}</span></div>
    </div>
    <div class="box">
      <span class="label">Demais Observações</span>
      <div>${escapeHtml(bulletin.additionalObservations || '—')}</div>
    </div>
  </div>
</body>
</html>`;
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return typeof withTable.lastAutoTable?.finalY === 'number'
    ? withTable.lastAutoTable.finalY
    : fallbackY;
}

function downloadSingleBulletinPdf(bulletin: TrafficBulletin, trips: BulletinTrip[]) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Page 1: Checklist de Inspeção Veicular
  doc.setTextColor(11, 59, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('CHECK LIST DE INSPEÇÃO VEICULAR — USO DIÁRIO', margin, 14);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('IATR Gestão em Frotas · Boletim Diário de Tráfego', margin, 19);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`BDT Nº: ${bulletin.bulletinNumber}`, pageWidth - margin, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Data: ${bulletin.date} · Status: ${bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho'}`,
    pageWidth - margin,
    19,
    { align: 'right' }
  );

  doc.setDrawColor(11, 59, 102);
  doc.setLineWidth(0.5);
  doc.line(margin, 22, pageWidth - margin, 22);

  autoTable(doc, {
    startY: 25,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
    body: [
      [
        `Placa: ${bulletin.plate || '—'}`,
        `Modelo: ${bulletin.model || '—'}`,
        `Cor / Ano: ${bulletin.color || '—'} / ${bulletin.year || '—'}`,
        `KM Atual: ${bulletin.currentKm} km`,
      ],
      [
        { content: `Motorista / Condutor: ${bulletin.driverName || '—'}`, colSpan: 2 },
        `Setor: ${bulletin.sector || '—'}`,
        `Combustível: ${bulletin.fuelInitial}% → ${bulletin.fuelFinal}% ${bulletin.refueled ? `(+${bulletin.refueledLiters}L)` : ''}`,
      ],
    ],
  });

  let cursorY = getLastTableY(doc, 42) + 5;
  doc.setTextColor(11, 59, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Pneus / Rodas (S = OK | N = Não existente | A = Avariado)', margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: margin, right: margin },
    head: [['Item', ...TIRE_COLUMNS.map((c) => c.label)]],
    body: TIRE_ROWS.map((row) => [
      row.label,
      ...TIRE_COLUMNS.map((col) => bulletin.tires[`${row.id}_${col.key}`] || '—'),
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.6, textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center' },
    },
  });

  cursorY = getLastTableY(doc, cursorY + 22) + 5;

  for (const sec of CHECKLIST_SECTIONS) {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      cursorY = 14;
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [[sec.title, 'Status']],
      body: sec.items.map((item) => [item.label, bulletin.checklist[item.id] || '—']),
      styles: { fontSize: 7.5, cellPadding: 1.4, textColor: [15, 23, 42] },
      headStyles: { fillColor: [11, 59, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'center', cellWidth: 16, fontStyle: 'bold' } },
    });

    cursorY = getLastTableY(doc, cursorY + 18) + 3.5;
  }

  if (cursorY > pageHeight - 40) {
    doc.addPage();
    cursorY = 14;
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
    body: [
      [
        {
          content: `Observações / Avarias Encontradas: ${bulletin.observations || 'Nenhuma observação registrada.'}`,
          colSpan: 2,
        },
      ],
      [
        `Assinatura do Gestor da Frota: ${bulletin.fleetManagerSignature || '—'}`,
        `Uso da Frota: ${formatReleaseLabel(bulletin.fleetReleased)}${
          bulletin.fleetReleased === 'nao_liberado' && bulletin.notReleasedReason
            ? ` — ${bulletin.notReleasedReason}`
            : ''
        }`,
      ],
    ],
  });

  const attachedPhotos = VEHICLE_PHOTO_VIEWS.map((view) => ({
    ...view,
    src: bulletin.vehiclePhotos?.[view.key] || '',
  })).filter((item) => item.src.length > 0);

  if (attachedPhotos.length > 0) {
    cursorY = getLastTableY(doc, cursorY + 20) + 7;
    if (cursorY > pageHeight - 70) {
      doc.addPage();
      cursorY = 14;
    }

    doc.setTextColor(11, 59, 102);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Registro Fotográfico de Lataria e Perímetro', margin, cursorY);
    cursorY += 4;

    const cardWidth = (pageWidth - margin * 2 - 6) / 2;
    const cardHeight = 46;

    attachedPhotos.forEach((photo, idx) => {
      const col = idx % 2;
      if (col === 0 && cursorY + cardHeight > pageHeight - 16) {
        doc.addPage();
        cursorY = 14;
      }
      const x = margin + col * (cardWidth + 6);
      doc.setDrawColor(203, 213, 225);
      doc.rect(x, cursorY, cardWidth, cardHeight);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(photo.label, x + 2.5, cursorY + 5);

      try {
        const format = photo.src.startsWith('data:image/png')
          ? 'PNG'
          : photo.src.startsWith('data:image/webp')
          ? 'WEBP'
          : 'JPEG';
        doc.addImage(photo.src, format, x + 2.5, cursorY + 7, cardWidth - 5, cardHeight - 9.5);
      } catch {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text('Imagem anexada (visualização no sistema)', x + 3, cursorY + 24);
      }

      if (col === 1 || idx === attachedPhotos.length - 1) {
        cursorY += cardHeight + 4;
      }
    });
  }

  // Page 2: Registro dos Deslocamentos do Dia
  doc.addPage();
  doc.setTextColor(11, 59, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('REGISTRO DOS DESLOCAMENTOS DO DIA', margin, 14);

  const totalDistanceKm = trips.reduce((sum, t) => {
    if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
      return sum + (t.arrivalKm - t.departureKm);
    }
    return sum;
  }, 0);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `BDT Nº ${bulletin.bulletinNumber} · Total percorrido: ${totalDistanceKm} km`,
    pageWidth - margin,
    14,
    { align: 'right' }
  );

  doc.setDrawColor(11, 59, 102);
  doc.setLineWidth(0.5);
  doc.line(margin, 17, pageWidth - margin, 17);

  autoTable(doc, {
    startY: 21,
    margin: { left: margin, right: margin },
    head: [['Endereço Residência', 'Hora Saída', 'KM Saída', 'Chegada Empresa', 'KM Chegada']],
    body: [
      [
        bulletin.residenceAddress || '—',
        bulletin.residenceDepartureTime || '—',
        String(bulletin.residenceDepartureKm),
        bulletin.companyArrivalTime || '—',
        String(bulletin.companyArrivalKm),
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
  });

  cursorY = getLastTableY(doc, 38) + 5;

  const tripRows =
    trips.length === 0
      ? [['Nenhum deslocamento registrado neste boletim.', '—', '—', '—', '—', '—', '—', '—', '—']]
      : trips.map((t) => [
          t.destination,
          t.serviceOrderNumber || '—',
          t.departureTime || '—',
          String(t.departureKm),
          t.arrivalTime || '—',
          String(t.arrivalKm),
          t.serviceExecuted || '—',
          t.nextDepartureTime || '—',
          `${formatSeverityLabel(t.roadConditionSeverity)}${
            t.roadConditionSummary ? ` — ${t.roadConditionSummary}` : ''
          }`,
        ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [
      [
        'Destino',
        'Nº O.S.',
        'Saída',
        'KM Part.',
        'Chegada',
        'KM Cheg.',
        'Serviço Executado',
        'Hora Saída',
        'Condição da Via',
      ],
    ],
    body: tripRows,
    styles: { fontSize: 7, cellPadding: 1.6, textColor: [15, 23, 42] },
    headStyles: { fillColor: [11, 59, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
  });

  cursorY = getLastTableY(doc, cursorY + 25) + 5;
  if (cursorY > pageHeight - 36) {
    doc.addPage();
    cursorY = 14;
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
    body: [
      [
        `Motorista / Condutor: ${bulletin.driverSignature || bulletin.driverName || '—'}`,
        `Equipe: ${bulletin.team || '—'}`,
      ],
      [
        {
          content: `Demais Observações: ${bulletin.additionalObservations || 'Nenhuma observação adicional.'}`,
          colSpan: 2,
        },
      ],
      ...(bulletin.updatedByName
        ? [
            [
              {
                content: `Registro / Última Alteração: ${bulletin.updatedByName}${
                  bulletin.updatedByEmail ? ` (${bulletin.updatedByEmail})` : ''
                }`,
                colSpan: 2,
              },
            ],
          ]
        : []),
    ],
  });

  const safeNum = (bulletin.bulletinNumber || 'BDT').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeNum}_${bulletin.date}.pdf`);
}

export function BdtReportModal({ bulletin, trips, onClose }: BdtReportModalProps) {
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

  const handleSaveHtml = () => {
    const safeNum = (bulletin.bulletinNumber || 'BDT').replace(/[^a-zA-Z0-9_-]/g, '_');
    const html = buildStandaloneHtmlReport(bulletin, trips);
    triggerDownload(html, `${safeNum}_${bulletin.date}.html`, 'text/html;charset=utf-8');
  };

  const handleSaveJson = () => {
    const safeNum = (bulletin.bulletinNumber || 'BDT').replace(/[^a-zA-Z0-9_-]/g, '_');
    const payload = JSON.stringify({ bulletin, trips }, null, 2);
    triggerDownload(payload, `${safeNum}_${bulletin.date}.json`, 'application/json;charset=utf-8');
  };

  const handleSavePdf = () => {
    downloadSingleBulletinPdf(bulletin, trips);
  };

  const totalDistanceKm = trips.reduce((sum, t) => {
    if (t.arrivalKm > t.departureKm && t.departureKm >= 0) {
      return sum + (t.arrivalKm - t.departureKm);
    }
    return sum;
  }, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Relatório do Boletim Diário de Tráfego"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-0 print:rounded-none">
        {/* Modal Toolbar (Hidden in print) */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Relatório BDT — <span className="font-mono">{bulletin.bulletinNumber}</span>
            </h2>
            <p className="text-xs text-slate-500">
              Pré-visualização completa para impressão ou salvamento em arquivo local
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Salvar Localmente (.html)</span>
            </button>

            <button
              type="button"
              onClick={handleSaveJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Salvar Dados (.json)</span>
            </button>

            <button
              type="button"
              onClick={handleSavePdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B3B66] text-white rounded-md hover:bg-[#082D4F] transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir / Salvar PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8 print:overflow-visible print:p-0">
          {/* Page 1: Inspection Checklist */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0B3B66] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B3B66]">
                  CHECK LIST DE INSPEÇÃO VEICULAR — USO DIÁRIO
                </h3>
                <p className="text-xs text-slate-600">
                  IATR Gestão em Frotas · Segurança e Conservação
                </p>
              </div>
              <div className="text-right font-mono text-xs text-slate-800 tabular-nums">
                <div>BDT Nº: {bulletin.bulletinNumber}</div>
                <div>
                  Data: {bulletin.date} · Status:{' '}
                  {bulletin.status === 'finalizado' ? 'Finalizado' : 'Rascunho'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">Placa</span>
                <span className="font-mono font-semibold text-slate-900">
                  {bulletin.plate || '—'}
                </span>
              </div>
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">Modelo</span>
                <span className="font-semibold text-slate-900">{bulletin.model || '—'}</span>
              </div>
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">Cor / Ano</span>
                <span className="font-semibold text-slate-900">
                  {bulletin.color || '—'} / {bulletin.year || '—'}
                </span>
              </div>
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">KM Atual</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {bulletin.currentKm} km
                </span>
              </div>
              <div className="border border-slate-300 p-2 rounded col-span-2">
                <span className="block text-slate-500">Motorista / Condutor</span>
                <span className="font-semibold text-slate-900">
                  {bulletin.driverName || '—'}
                </span>
              </div>
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">Setor</span>
                <span className="font-semibold text-slate-900">{bulletin.sector || '—'}</span>
              </div>
              <div className="border border-slate-300 p-2 rounded">
                <span className="block text-slate-500">Combustível</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {bulletin.fuelInitial}% → {bulletin.fuelFinal}%{' '}
                  {bulletin.refueled ? `(+${bulletin.refueledLiters}L)` : ''}
                </span>
              </div>
            </div>

            {VEHICLE_PHOTO_VIEWS.some((v) => Boolean(bulletin.vehiclePhotos?.[v.key])) && (
              <div>
                <h4 className="text-xs font-bold text-[#0B3B66] mb-1.5">
                  Registro Fotográfico de Lataria e Perímetro
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {VEHICLE_PHOTO_VIEWS.map((view) => {
                    const src = bulletin.vehiclePhotos?.[view.key] || '';
                    if (!src) return null;
                    return (
                      <div
                        key={view.key}
                        className="border border-slate-300 rounded p-2 bg-white space-y-1.5"
                      >
                        <div className="text-[11px] font-semibold text-slate-800">{view.label}</div>
                        <img
                          src={src}
                          alt={`Foto da vistoria - ${view.label}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-24 object-cover rounded border border-slate-200"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold text-[#0B3B66] mb-1.5">
                Pneus / Rodas (S = OK · N = Não existente · A = Avariado)
              </h4>
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left">Item</th>
                    {TIRE_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className="border border-slate-300 px-2 py-1.5 text-center"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {TIRE_ROWS.map((row) => (
                    <tr key={row.id}>
                      <td className="border border-slate-300 px-2.5 py-1">{row.label}</td>
                      {TIRE_COLUMNS.map((col) => (
                        <td
                          key={col.key}
                          className="border border-slate-300 px-2 py-1 text-center font-mono font-semibold"
                        >
                          {bulletin.tires[`${row.id}_${col.key}`] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {CHECKLIST_SECTIONS.map((sec) => (
                <div key={sec.id} className="border border-slate-300 rounded overflow-hidden">
                  <div className="bg-[#0B3B66] text-white px-2.5 py-1 text-xs font-semibold">
                    {sec.title}
                  </div>
                  <table className="w-full border-collapse text-xs">
                    <tbody>
                      {sec.items.map((item) => (
                        <tr key={item.id} className="border-t border-slate-200">
                          <td className="px-2.5 py-1 text-slate-800">{item.label}</td>
                          <td className="px-2.5 py-1 text-center font-mono font-bold w-10 border-l border-slate-200">
                            {bulletin.checklist[item.id] || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            <div className="border border-slate-300 p-3 rounded text-xs space-y-1">
              <div className="font-semibold text-slate-700">Observações / Avarias Encontradas</div>
              <div className="text-slate-900">
                {bulletin.observations || 'Nenhuma observação registrada.'}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-300 p-2.5 rounded">
                <span className="block text-slate-500">Assinatura do Gestor da Frota</span>
                <span className="font-semibold text-slate-900">
                  {bulletin.fleetManagerSignature || '—'}
                </span>
              </div>
              <div className="border border-slate-300 p-2.5 rounded">
                <span className="block text-slate-500">Uso da Frota</span>
                <span className="font-semibold text-slate-900">
                  {formatReleaseLabel(bulletin.fleetReleased)}
                  {bulletin.fleetReleased === 'nao_liberado' && bulletin.notReleasedReason
                    ? ` — ${bulletin.notReleasedReason}`
                    : ''}
                </span>
              </div>
            </div>
          </section>

          {/* Page 2: Daily Trip Log */}
          <section className="space-y-4 pt-6 border-t-2 border-dashed border-slate-300 print:border-t-0 print:pt-0 print:break-before-page">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0B3B66] pb-2">
              <h3 className="text-base font-bold text-[#0B3B66]">
                REGISTRO DOS DESLOCAMENTOS DO DIA
              </h3>
              <span className="font-mono text-xs text-slate-700 tabular-nums">
                BDT Nº {bulletin.bulletinNumber} · Total percorrido: {totalDistanceKm} km
              </span>
            </div>

            <table className="w-full border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                    Endereço Residência
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">Hora Saída</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">KM Saída</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Chegada na Empresa
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">KM Chegada</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-2.5 py-1.5">
                    {bulletin.residenceAddress || '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 font-mono">
                    {bulletin.residenceDepartureTime || '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 font-mono text-right tabular-nums">
                    {bulletin.residenceDepartureKm}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 font-mono">
                    {bulletin.companyArrivalTime || '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 font-mono text-right tabular-nums">
                    {bulletin.companyArrivalKm}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Destino</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Nº O.S.</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Saída</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">KM Part.</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Chegada</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">KM Cheg.</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">
                      Serviço Executado
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Hora Saída</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">
                      Condição da Via
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {trips.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="border border-slate-300 px-3 py-6 text-center text-slate-500"
                      >
                        Nenhum deslocamento registrado neste boletim.
                      </td>
                    </tr>
                  ) : (
                    trips.map((t) => (
                      <tr key={t.id}>
                        <td className="border border-slate-300 px-2 py-1.5">{t.destination}</td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono">
                          {t.serviceOrderNumber || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono">
                          {t.departureTime || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono text-right tabular-nums">
                          {t.departureKm}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono">
                          {t.arrivalTime || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono text-right tabular-nums">
                          {t.arrivalKm}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5">
                          {t.serviceExecuted || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono">
                          {t.nextDepartureTime || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5">
                          <span className="font-semibold">
                            {formatSeverityLabel(t.roadConditionSeverity)}
                          </span>
                          {t.roadConditionSummary ? ` — ${t.roadConditionSummary}` : ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-300 p-2.5 rounded">
                <span className="block text-slate-500">Motorista / Condutor</span>
                <span className="font-semibold text-slate-900">
                  {bulletin.driverSignature || bulletin.driverName || '—'}
                </span>
              </div>
              <div className="border border-slate-300 p-2.5 rounded">
                <span className="block text-slate-500">Equipe</span>
                <span className="font-semibold text-slate-900">{bulletin.team || '—'}</span>
              </div>
            </div>

            <div className="border border-slate-300 p-3 rounded text-xs space-y-1">
              <div className="font-semibold text-slate-700">Demais Observações</div>
              <div className="text-slate-900">
                {bulletin.additionalObservations || 'Nenhuma observação adicional.'}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
