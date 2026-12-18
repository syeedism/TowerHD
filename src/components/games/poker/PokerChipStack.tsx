interface PokerChipStackProps {
  amount: number;
  label?: string;
  isCash?: boolean;
  size?: 'sm' | 'md';
}

export function PokerChipStack({
  amount,
  label,
  isCash = false,
  size = 'md',
}: PokerChipStackProps) {
  if (amount <= 0) return null;

  const chipCount = amount >= 100 ? 4 : amount >= 25 ? 3 : amount >= 5 ? 2 : 1;
  const formatted = isCash ? `$${amount.toFixed(2)}` : Math.round(amount).toLocaleString();

  return (
    <div
      className={`animate-poker-chip-drop inline-flex items-center gap-2 rounded-full border border-amber-400/45 bg-slate-950/90 px-2.5 py-1 shadow-[0_6px_16px_rgba(0,0,0,0.55)] ${
        size === 'sm' ? 'text-[10px]' : 'text-xs'
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        width={size === 'sm' ? 14 : 18}
        height={size === 'sm' ? 14 : 18}
        aria-hidden="true"
        className="shrink-0"
      >
        {Array.from({ length: chipCount }, (_, idx) => {
          const y = 16 - idx * 3;
          const fill = idx % 2 === 0 ? '#10B981' : '#F59E0B';
          return (
            <g key={idx}>
              <ellipse cx="12" cy={y + 2} rx="8" ry="3.2" fill="#064E3B" />
              <ellipse cx="12" cy={y} rx="8" ry="3.2" fill={fill} stroke="#FEF3C7" strokeWidth="0.8" />
            </g>
          );
        })}
      </svg>

      <span className="font-mono font-semibold tabular-nums text-amber-300">
        {label ? `${label} ` : ''}
        {formatted}
      </span>
    </div>
  );
}
