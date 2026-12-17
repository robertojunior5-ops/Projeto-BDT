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
    <div className="bdt-panel-subtle flex flex-col items-center p-4 rounded-lg">
      <div className="w-full flex items-center justify-between mb-2">
        <span className="text-xs font-semibold bdt-text-secondary tracking-wide">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums">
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
        <line x1="90" y1="14" x2="90" y2="25" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" />
        <text x="12" y="102" fontSize="12" fontWeight="700" fill="currentColor">
          E
        </text>
        <text x="160" y="102" fontSize="12" fontWeight="700" fill="currentColor">
          F
        </text>

        {/* Needle */}
        <g transform={`translate(90, 88) rotate(${angle})`}>
          <polygon points="-3.5,0 3.5,0 0,-58" fill="currentColor" />
          <circle cx="0" cy="0" r="6" fill="currentColor" />
        </g>
      </svg>

      <div className="w-full mt-2 flex items-center gap-2 min-h-[44px] sm:min-h-[32px]">
        <Fuel className="w-4 h-4 bdt-text-muted shrink-0" />
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={clamped}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={`Ajustar nível de combustível ${label}`}
          className="w-full h-7 sm:h-5 cursor-pointer disabled:opacity-50"
          style={{ accentColor: 'var(--accent)' }}
        />
      </div>
    </div>
  );
}
