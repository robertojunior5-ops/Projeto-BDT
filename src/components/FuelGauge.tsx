import React from 'react';
import { Fuel } from 'lucide-react';

interface FuelGaugeProps {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (nextValue: number) => void;
}

export function FuelGauge({ label, value, disabled, onChange }: FuelGaugeProps) {
  const clamped = Math.min(100, Math.max(0, value));
  // -90deg (Empty / E) to +90deg (Full / F)
  const angle = -90 + (clamped / 100) * 180;

  return (
    <div className="flex flex-col items-center p-4 border border-slate-200 rounded-lg bg-slate-50/50">
      <div className="w-full flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-700 tracking-wide">{label}</span>
        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
          {clamped}%
        </span>
      </div>

      <svg
        viewBox="0 0 180 105"
        className="w-44 h-24 overflow-visible"
        aria-label={`${label}: ${clamped}%`}
      >
        {/* Red (Empty) segment */}
        <path
          d="M 20 88 A 70 70 0 0 1 48 32"
          fill="none"
          stroke="#DC2626"
          strokeWidth="14"
          strokeLinecap="butt"
        />
        {/* Amber (Mid) segment */}
        <path
          d="M 52 29 A 70 70 0 0 1 128 29"
          fill="none"
          stroke="#D97706"
          strokeWidth="14"
          strokeLinecap="butt"
        />
        {/* Green (Full) segment */}
        <path
          d="M 132 32 A 70 70 0 0 1 160 88"
          fill="none"
          stroke="#16A34A"
          strokeWidth="14"
          strokeLinecap="butt"
        />

        {/* Tick marks */}
        <line x1="90" y1="14" x2="90" y2="25" stroke="#334155" strokeWidth="2" />
        <text x="12" y="102" fontSize="12" fontWeight="700" fill="#0F172A">
          E
        </text>
        <text x="160" y="102" fontSize="12" fontWeight="700" fill="#0F172A">
          F
        </text>

        {/* Needle */}
        <g transform={`translate(90, 88) rotate(${angle})`}>
          <polygon points="-3.5,0 3.5,0 0,-58" fill="#0F172A" />
          <circle cx="0" cy="0" r="6" fill="#0F172A" />
        </g>
      </svg>

      <div className="w-full mt-2 flex items-center gap-2">
        <Fuel className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={clamped}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={`Ajustar nível de combustível ${label}`}
          className="w-full accent-[#0B3B66] cursor-pointer disabled:opacity-50"
        />
      </div>
    </div>
  );
}
