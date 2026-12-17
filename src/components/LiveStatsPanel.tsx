import React from 'react';
import { RotateCcw, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import { RISK_CONFIGS, formatCurrency, formatMultiplier } from '../game/towerEngine';
import type { RoundHistoryItem, SessionStats } from '../types/game';

interface LiveStatsPanelProps {
  stats: SessionStats;
  history: RoundHistoryItem[];
  onResetStats: () => void;
  onVerifyRound: (item: RoundHistoryItem) => void;
}

export const LiveStatsPanel: React.FC<LiveStatsPanelProps> = ({
  stats,
  history,
  onResetStats,
  onVerifyRound,
}) => {
  const winRate =
    stats.totalBets > 0 ? Math.round((stats.wins / stats.totalBets) * 100) : 0;

  // Build SVG Sparkline coordinates
  const pts = stats.profitHistory.length > 0 ? stats.profitHistory : [0];
  const minVal = Math.min(0, ...pts);
  const maxVal = Math.max(0, ...pts);
  const range = Math.max(1, maxVal - minVal);
  const width = 320;
  const height = 96;
  const padY = 10;

  const toX = (i: number) =>
    pts.length === 1 ? width : (i / (pts.length - 1)) * width;
  const toY = (v: number) =>
    height - padY - ((v - minVal) / range) * (height - padY * 2);

  const zeroY = toY(0);
  const polylinePoints = pts.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const areaPoints = `0,${zeroY.toFixed(1)} ${polylinePoints} ${toX(pts.length - 1).toFixed(1)},${zeroY.toFixed(1)}`;
  const isPositive = stats.netProfit >= 0;
  const lineColor = isPositive ? '#34D399' : '#FF6B76';

  return (
    <div className="space-y-3.5 text-xs" data-testid="live-stats-panel">
      {/* Top 4 KPI Metrics */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5">
          <span className="text-[#8E95A5] block">Net Profit</span>
          <div className="flex items-center gap-1 mt-0.5">
            {isPositive ? (
              <TrendingUp className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 text-[#FF6B76] shrink-0" aria-hidden="true" />
            )}
            <span
              data-testid="stat-net-profit"
              className={`font-mono text-sm font-bold tabular-nums ${
                isPositive ? 'text-[#34D399]' : 'text-[#FF6B76]'
              }`}
            >
              {stats.netProfit > 0 ? '+' : ''}
              {formatCurrency(stats.netProfit)}
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5">
          <span className="text-[#8E95A5] block">Wagered</span>
          <span className="font-mono text-sm font-bold text-[#F3F4F6] tabular-nums mt-0.5 block">
            {formatCurrency(stats.wagered)}
          </span>
        </div>

        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5">
          <span className="text-[#8E95A5] block">Win / Loss</span>
          <span
            data-testid="stat-win-loss"
            className="font-mono text-sm font-bold text-[#F3F4F6] tabular-nums mt-0.5 block"
          >
            <span className="text-[#34D399]">{stats.wins}</span>
            <span className="text-[#565D70] mx-1">/</span>
            <span className="text-[#FF6B76]">{stats.losses}</span>
            <span className="text-[11px] font-normal text-[#8E95A5] ml-1.5">
              ({winRate}%)
            </span>
          </span>
        </div>

        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5">
          <span className="text-[#8E95A5] block">Best Multiplier</span>
          <span className="font-mono text-sm font-bold text-[#F5C438] tabular-nums mt-0.5 block">
            {stats.bestMultiplier > 0 ? formatMultiplier(stats.bestMultiplier) : '—'}
          </span>
        </div>
      </div>

      {/* Live Profit Curve Chart */}
      <div className="rounded-lg bg-[#101217] border border-[#232734] p-2.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8E95A5]">
            Profit Trajectory ({stats.totalBets} rounds)
          </span>
          <button
            type="button"
            onClick={onResetStats}
            aria-label="Reset session statistics"
            className="inline-flex items-center gap-1 text-[11px] text-[#8E95A5] hover:text-[#F5C438] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-24 overflow-visible"
          role="img"
          aria-label="Session profit sparkline"
        >
          <defs>
            <linearGradient id="aureliaProfitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Zero baseline */}
          <line
            x1="0"
            y1={zeroY}
            x2={width}
            y2={zeroY}
            stroke="#2C3140"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {pts.length > 1 && (
            <>
              <polygon points={areaPoints} fill="url(#aureliaProfitGrad)" />
              <polyline
                fill="none"
                stroke={lineColor}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePoints}
              />
            </>
          )}

          {/* Latest point dot */}
          <circle
            cx={toX(pts.length - 1)}
            cy={toY(pts[pts.length - 1])}
            r="3.5"
            fill={lineColor}
            stroke="#0D0E12"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Recent Rounds History */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[#8E95A5] block">
          Recent Rounds
        </span>

        {history.length === 0 ? (
          <div className="rounded-lg bg-[#111319] border border-[#222633] py-5 text-center text-[#7D8596]">
            Complete a round to track multipliers and verify proofs.
          </div>
        ) : (
          <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
            {history.slice(0, 20).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#111319] border border-[#232734] px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                      item.won
                        ? 'bg-[#34D399]/15 text-[#34D399]'
                        : 'bg-[#D92D3A]/15 text-[#FF6B76]'
                    }`}
                  >
                    {item.won ? formatMultiplier(item.multiplier) : '0.00×'}
                  </span>
                  <div className="truncate text-[11px] text-[#C5CAD6]">
                    <span>{RISK_CONFIGS[item.risk].label}</span>
                    <span className="text-[#565D70] mx-1">·</span>
                    <span className="tabular-nums">F{item.floorsCleared}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      item.profit >= 0 ? 'text-[#34D399]' : 'text-[#FF6B76]'
                    }`}
                  >
                    {item.profit >= 0 ? '+' : ''}
                    {formatCurrency(item.profit)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onVerifyRound(item)}
                    aria-label={`Verify round ${item.nonce}`}
                    title="Verify Provably Fair proof"
                    className="p-1 rounded bg-[#1A1D26] hover:bg-[#252936] text-[#8E95A5] hover:text-[#F5C438] transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
