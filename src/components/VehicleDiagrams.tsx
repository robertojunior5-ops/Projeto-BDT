import React from 'react';

export function VehicleDiagrams() {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {/* Frente */}
      <div className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col items-center">
        <span className="text-xs font-semibold text-slate-700 mb-2">Frente</span>
        <svg viewBox="0 0 160 88" className="w-full max-w-[150px] h-20 text-slate-700" aria-label="Vista frontal do veículo">
          <path d="M35 34 L48 16 L112 16 L125 34 Z" fill="#F1F5F9" stroke="currentColor" strokeWidth="1.5" />
          <path d="M22 36 Q24 30 35 30 L125 30 Q136 30 138 36 L140 58 Q140 65 132 65 L28 65 Q20 65 20 58 Z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
          <rect x="26" y="40" width="22" height="9" rx="2" fill="#E2E8F0" stroke="currentColor" strokeWidth="1.2" />
          <rect x="112" y="40" width="22" height="9" rx="2" fill="#E2E8F0" stroke="currentColor" strokeWidth="1.2" />
          <rect x="58" y="43" width="44" height="12" rx="2" fill="#F8FAFC" stroke="currentColor" strokeWidth="1.2" />
          <rect x="25" y="65" width="16" height="9" rx="2" fill="#1E293B" />
          <rect x="119" y="65" width="16" height="9" rx="2" fill="#1E293B" />
        </svg>
      </div>

      {/* Lateral Esquerda */}
      <div className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col items-center">
        <span className="text-xs font-semibold text-slate-700 mb-2">Lateral Esquerda</span>
        <svg viewBox="0 0 180 88" className="w-full max-w-[165px] h-20 text-slate-700" aria-label="Vista lateral esquerda do veículo">
          <path d="M18 52 L24 38 L52 34 L72 20 L124 20 L146 36 L164 40 L166 56 L18 56 Z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
          <path d="M58 35 L74 23 L121 23 L140 35 Z" fill="#F1F5F9" stroke="currentColor" strokeWidth="1.2" />
          <line x1="98" y1="23" x2="98" y2="55" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="46" cy="58" r="12" fill="#1E293B" />
          <circle cx="46" cy="58" r="5" fill="#E2E8F0" />
          <circle cx="136" cy="58" r="12" fill="#1E293B" />
          <circle cx="136" cy="58" r="5" fill="#E2E8F0" />
        </svg>
      </div>

      {/* Lateral Direita */}
      <div className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col items-center">
        <span className="text-xs font-semibold text-slate-700 mb-2">Lateral Direita</span>
        <svg viewBox="0 0 180 88" className="w-full max-w-[165px] h-20 text-slate-700" aria-label="Vista lateral direita do veículo">
          <path d="M162 52 L156 38 L128 34 L108 20 L56 20 L34 36 L16 40 L14 56 L162 56 Z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
          <path d="M122 35 L106 23 L59 23 L40 35 Z" fill="#F1F5F9" stroke="currentColor" strokeWidth="1.2" />
          <line x1="82" y1="23" x2="82" y2="55" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="44" cy="58" r="12" fill="#1E293B" />
          <circle cx="44" cy="58" r="5" fill="#E2E8F0" />
          <circle cx="134" cy="58" r="12" fill="#1E293B" />
          <circle cx="134" cy="58" r="5" fill="#E2E8F0" />
        </svg>
      </div>

      {/* Traseira */}
      <div className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col items-center">
        <span className="text-xs font-semibold text-slate-700 mb-2">Traseira</span>
        <svg viewBox="0 0 160 88" className="w-full max-w-[150px] h-20 text-slate-700" aria-label="Vista traseira do veículo">
          <path d="M35 34 L48 16 L112 16 L125 34 Z" fill="#F1F5F9" stroke="currentColor" strokeWidth="1.5" />
          <path d="M22 36 Q24 30 35 30 L125 30 Q136 30 138 36 L140 58 Q140 65 132 65 L28 65 Q20 65 20 58 Z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
          <rect x="26" y="38" width="24" height="10" rx="2" fill="#FEE2E2" stroke="#B91C1C" strokeWidth="1.2" />
          <rect x="110" y="38" width="24" height="10" rx="2" fill="#FEE2E2" stroke="#B91C1C" strokeWidth="1.2" />
          <rect x="64" y="45" width="32" height="10" rx="1.5" fill="#F8FAFC" stroke="currentColor" strokeWidth="1.2" />
          <rect x="25" y="65" width="16" height="9" rx="2" fill="#1E293B" />
          <rect x="119" y="65" width="16" height="9" rx="2" fill="#1E293B" />
        </svg>
      </div>
    </div>
  );
}
