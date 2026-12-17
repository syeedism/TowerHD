import { formatChronoMultiplier } from './chronoMultipliers';

export interface ChronoLiveStats {
  totalDrops: number;
  totalWagered: number;
  totalPayout: number;
  wins: number;
  losses: number;
  bestMultiplier: number;
  goldenHits: number;
  profitSeries: number[];
}

interface LiveStatsPanelProps {
  stats: ChronoLiveStats;
}

export function LiveStatsPanel({ stats }: LiveStatsPanelProps) {
  const netProfit = Math.round((stats.totalPayout - stats.totalWagered) * 100) / 100;
  const winRate =
    stats.totalDrops > 0 ? ((stats.wins / stats.totalDrops) * 100).toFixed(1) : '0.0';

  const width = 320;
  const height = 96;
  const padX = 6;
  const padY = 10;

  const series = stats.profitSeries.length > 0 ? [0, ...stats.profitSeries] : [0, 0];
  const minVal = Math.min(0, ...series);
  const maxVal = Math.max(0, ...series);
  const range = Math.max(1, maxVal - minVal);

  const toX = (idx: number) =>
    padX + (idx / Math.max(1, series.length - 1)) * (width - padX * 2);
  const toY = (val: number) =>
    height - padY - ((val - minVal) / range) * (height - padY * 2);

  const zeroY = toY(0);
  const points = series.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const lastX = toX(series.length - 1);
  const lastY = toY(series[series.length - 1]);
  const areaPoints = `${toX(0).toFixed(1)},${zeroY.toFixed(1)} ${points} ${lastX.toFixed(1)},${zeroY.toFixed(1)}`;
  const lineColor = netProfit >= 0 ? '#10b981' : '#f43f5e';

  return (
    <div className="p-4 flex flex-col gap-3 h-full justify-between">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">Net Profit</span>
        <span
          className={`text-lg font-mono tabular-nums font-bold ${
            netProfit > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : netProfit < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-stone-900 dark:text-stone-100'
          }`}
        >
          {netProfit >= 0 ? '+' : ''}
          {netProfit.toFixed(2)} USDT
        </span>
      </div>

      <div className="bg-stone-100 dark:bg-[#0e0e12] border border-stone-200 dark:border-white/[0.06] rounded-lg p-2.5 flex flex-col gap-1">
        <div className="flex items-center justify-between text-[11px] text-stone-500 font-mono">
          <span>Profit Curve</span>
          <span>{stats.totalDrops} drops</span>
        </div>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-24 overflow-visible"
          preserveAspectRatio="none"
          aria-label="Live session profit chart"
        >
          <defs>
            <linearGradient id="towerhd-chrono-profit-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="rgba(148,163,184,0.28)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          {stats.profitSeries.length > 0 && (
            <>
              <polygon points={areaPoints} fill="url(#towerhd-chrono-profit-fill)" />
              <polyline
                fill="none"
                stroke={lineColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
              <circle cx={lastX} cy={lastY} r="3.5" fill={lineColor} />
            </>
          )}
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="p-2.5 rounded-lg bg-stone-100 dark:bg-[#0e0e12] border border-stone-200 dark:border-white/[0.06] flex flex-col gap-0.5">
          <span className="text-stone-500 dark:text-stone-400">Wagered</span>
          <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
            {stats.totalWagered.toFixed(2)} USDT
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-stone-100 dark:bg-[#0e0e12] border border-stone-200 dark:border-white/[0.06] flex flex-col gap-0.5">
          <span className="text-stone-500 dark:text-stone-400">Total Payout</span>
          <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
            {stats.totalPayout.toFixed(2)} USDT
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-stone-100 dark:bg-[#0e0e12] border border-stone-200 dark:border-white/[0.06] flex flex-col gap-0.5">
          <span className="text-stone-500 dark:text-stone-400">Wins / Losses</span>
          <span className="font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
            <span className="text-emerald-600 dark:text-emerald-400">{stats.wins}</span>
            <span className="text-stone-400 mx-1">/</span>
            <span className="text-rose-600 dark:text-rose-400">{stats.losses}</span>
            <span className="text-stone-500 ml-1.5">({winRate}%)</span>
          </span>
        </div>

        <div className="p-2.5 rounded-lg bg-stone-100 dark:bg-[#0e0e12] border border-stone-200 dark:border-white/[0.06] flex flex-col gap-0.5">
          <span className="text-stone-500 dark:text-stone-400">Best · 2× Hits</span>
          <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
            {stats.bestMultiplier > 0 ? formatChronoMultiplier(stats.bestMultiplier) : '—'}
            <span className="text-stone-400 mx-1.5">·</span>
            {stats.goldenHits}
          </span>
        </div>
      </div>
    </div>
  );
}
