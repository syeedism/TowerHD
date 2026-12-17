import React from 'react';
import { Infinity as InfinityIcon, Play, Square } from 'lucide-react';
import {
  RISK_CONFIGS,
  TOTAL_FLOORS,
  formatCurrency,
  formatMultiplier,
  getFloorMultiplier,
} from '../game/towerEngine';
import type { AutoBetConfig, RiskLevel } from '../types/game';

interface AutoBetPanelProps {
  config: AutoBetConfig;
  onChange: (next: AutoBetConfig) => void;
  risk: RiskLevel;
  autoBetActive: boolean;
  roundsDone: number;
  autoProfit: number;
  statusMessage: string | null;
  onStart: () => void;
  onStop: () => void;
  isManualPlaying: boolean;
  canStart: boolean;
}

const ROUND_PRESETS = [0, 10, 25, 50, 100];

export const AutoBetPanel: React.FC<AutoBetPanelProps> = ({
  config,
  onChange,
  risk,
  autoBetActive,
  roundsDone,
  autoProfit,
  statusMessage,
  onStart,
  onStop,
  isManualPlaying,
  canStart,
}) => {
  const cfg = RISK_CONFIGS[risk];
  const targetMult = getFloorMultiplier(risk, config.targetFloor);

  const updatePatternCol = (floorIdx: number, col: number) => {
    const nextPattern = [...config.patternCols];
    nextPattern[floorIdx] = col;
    onChange({ ...config, patternCols: nextPattern });
  };

  return (
    <div className="space-y-3.5 text-xs">
      {/* Start / Stop Auto Bet CTA */}
      {autoBetActive ? (
        <button
          type="button"
          onClick={onStop}
          data-testid="auto-bet-stop"
          className="w-full h-11 rounded-lg bg-[#D92D3A] hover:bg-[#E73B48] text-white font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Square className="w-4 h-4 fill-current" aria-hidden="true" />
          <span>
            Stop Auto Bet ({roundsDone}
            {config.totalRounds > 0 ? `/${config.totalRounds}` : ''})
          </span>
        </button>
      ) : (
        <button
          type="button"
          disabled={!canStart || isManualPlaying}
          onClick={onStart}
          data-testid="auto-bet-start"
          className="w-full h-11 rounded-lg bg-[#E56B1F] hover:bg-[#F07A2E] text-white font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          <span>Start Auto Bet</span>
        </button>
      )}

      {/* Live Auto Run Status */}
      {(autoBetActive || statusMessage) && (
        <div className="rounded-lg bg-[#1A1D26] border border-[#282C3A] px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#C5CAD6] truncate">
            {autoBetActive
              ? `Running round ${roundsDone + 1}${
                  config.totalRounds > 0 ? ` of ${config.totalRounds}` : ''
                }`
              : statusMessage}
          </span>
          <span
            className={`font-mono font-semibold tabular-nums shrink-0 ${
              autoProfit >= 0 ? 'text-[#34D399]' : 'text-[#FF6B76]'
            }`}
          >
            {autoProfit >= 0 ? '+' : ''}
            {formatCurrency(autoProfit)}
          </span>
        </div>
      )}

      {/* Rounds & Target Cashout Floor */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1.5">
          <label htmlFor="auto-rounds-input" className="text-[#9CA3AF] font-medium block">
            Number of Bets
          </label>
          <div className="flex items-center gap-1">
            <input
              id="auto-rounds-input"
              type="number"
              min={0}
              disabled={autoBetActive}
              value={config.totalRounds}
              onChange={(e) =>
                onChange({
                  ...config,
                  totalRounds: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                })
              }
              className="w-full h-9 px-2.5 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6] tabular-nums disabled:opacity-60"
            />
            {config.totalRounds === 0 && (
              <span
                title="Infinite rounds until stopped"
                className="px-2 h-9 rounded-lg bg-[#1B1E27] border border-[#2A2E3D] flex items-center text-[#F5C438]"
              >
                <InfinityIcon className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {ROUND_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={autoBetActive}
                onClick={() => onChange({ ...config, totalRounds: n })}
                className={`flex-1 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-50 ${
                  config.totalRounds === n
                    ? 'bg-[#F5C438]/20 text-[#F5C438] border border-[#F5C438]/50'
                    : 'bg-[#1A1D26] text-[#9CA3AF] border border-[#262A37] hover:text-white'
                }`}
              >
                {n === 0 ? '∞' : n}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="auto-target-floor" className="text-[#9CA3AF] font-medium">
              Target Floor
            </label>
            <span className="font-mono font-bold text-[#F5C438] tabular-nums">
              {formatMultiplier(targetMult)}
            </span>
          </div>
          <select
            id="auto-target-floor"
            disabled={autoBetActive}
            value={config.targetFloor}
            onChange={(e) =>
              onChange({ ...config, targetFloor: Number(e.target.value) })
            }
            className="w-full h-9 px-2.5 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none text-[#F3F4F6] font-mono disabled:opacity-60 cursor-pointer"
          >
            {Array.from({ length: TOTAL_FLOORS }, (_, i) => i + 1).map((f) => (
              <option key={f} value={f}>
                Floor {f} ({formatMultiplier(getFloorMultiplier(risk, f))})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#7D8596]">
            Auto-cashout upon clearing Floor {config.targetFloor}
          </p>
        </div>
      </div>

      {/* Tile Picking Strategy */}
      <div className="space-y-2">
        <span className="text-[#9CA3AF] font-medium block">Tile Selection Strategy</span>
        <div className="grid grid-cols-3 gap-1.5 bg-[#101217] p-1 rounded-lg border border-[#232734]">
          {(
            [
              { id: 'random', label: 'Random' },
              { id: 'fixed', label: 'Fixed Col' },
              { id: 'pattern', label: 'Path' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={autoBetActive}
              onClick={() => onChange({ ...config, tileStrategy: opt.id })}
              className={`py-1.5 rounded-md font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                config.tileStrategy === opt.id
                  ? 'bg-[#252116] text-[#F5C438] border border-[#F5C438]/60'
                  : 'text-[#8E95A5] hover:text-white border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {config.tileStrategy === 'fixed' && (
          <div className="flex items-center gap-1.5">
            <span className="text-[#8E95A5] shrink-0">Column:</span>
            {Array.from({ length: cfg.tilesPerRow }, (_, col) => (
              <button
                key={col}
                type="button"
                disabled={autoBetActive}
                onClick={() => onChange({ ...config, fixedCol: col })}
                className={`flex-1 py-1.5 rounded-md font-mono font-semibold border transition-colors cursor-pointer ${
                  Math.min(config.fixedCol, cfg.tilesPerRow - 1) === col
                    ? 'bg-[#E56B1F] border-[#FF9B52] text-white'
                    : 'bg-[#1A1D26] border-[#292D3A] text-[#9CA3AF] hover:text-white'
                }`}
              >
                Tile {col + 1}
              </button>
            ))}
          </div>
        )}

        {config.tileStrategy === 'pattern' && (
          <div className="rounded-lg bg-[#101217] border border-[#232734] p-2 space-y-1 max-h-36 overflow-y-auto">
            {Array.from({ length: config.targetFloor }, (_, idx) => {
              const floorIdx = config.targetFloor - 1 - idx;
              const selectedCol = Math.min(
                config.patternCols[floorIdx] ?? 0,
                cfg.tilesPerRow - 1
              );
              return (
                <div key={floorIdx} className="flex items-center gap-1.5">
                  <span className="w-7 text-[11px] font-mono text-[#7D8596]">
                    F{floorIdx + 1}
                  </span>
                  <div className="flex-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${cfg.tilesPerRow}, 1fr)` }}>
                    {Array.from({ length: cfg.tilesPerRow }, (_, col) => (
                      <button
                        key={col}
                        type="button"
                        disabled={autoBetActive}
                        onClick={() => updatePatternCol(floorIdx, col)}
                        className={`h-6 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                          selectedCol === col
                            ? 'bg-[#E56B1F] text-white'
                            : 'bg-[#1C1F29] text-[#7D8596] hover:text-white'
                        }`}
                      >
                        {col + 1}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* On Win / On Loss Progression */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5 space-y-1.5">
          <span className="text-[#9CA3AF] font-medium block">On Win</span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={autoBetActive}
              onClick={() => onChange({ ...config, onWinMode: 'reset' })}
              className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                config.onWinMode === 'reset'
                  ? 'bg-[#F5C438]/20 text-[#F5C438]'
                  : 'bg-[#1A1D26] text-[#8E95A5]'
              }`}
            >
              Reset
            </button>
            <button
              type="button"
              disabled={autoBetActive}
              onClick={() => onChange({ ...config, onWinMode: 'increase' })}
              className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                config.onWinMode === 'increase'
                  ? 'bg-[#F5C438]/20 text-[#F5C438]'
                  : 'bg-[#1A1D26] text-[#8E95A5]'
              }`}
            >
              + %
            </button>
          </div>
          {config.onWinMode === 'increase' && (
            <div className="relative">
              <input
                type="number"
                min={1}
                disabled={autoBetActive}
                aria-label="Increase bet on win percent"
                value={config.onWinPercent}
                onChange={(e) =>
                  onChange({
                    ...config,
                    onWinPercent: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-8 px-2 pr-6 rounded bg-[#181B23] border border-[#2B303E] font-mono text-[#F3F4F6] tabular-nums"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5]">%</span>
            </div>
          )}
        </div>

        <div className="rounded-lg bg-[#111319] border border-[#232734] p-2.5 space-y-1.5">
          <span className="text-[#9CA3AF] font-medium block">On Loss</span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={autoBetActive}
              onClick={() => onChange({ ...config, onLossMode: 'reset' })}
              className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                config.onLossMode === 'reset'
                  ? 'bg-[#F5C438]/20 text-[#F5C438]'
                  : 'bg-[#1A1D26] text-[#8E95A5]'
              }`}
            >
              Reset
            </button>
            <button
              type="button"
              disabled={autoBetActive}
              onClick={() => onChange({ ...config, onLossMode: 'increase' })}
              className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                config.onLossMode === 'increase'
                  ? 'bg-[#F5C438]/20 text-[#F5C438]'
                  : 'bg-[#1A1D26] text-[#8E95A5]'
              }`}
            >
              + %
            </button>
          </div>
          {config.onLossMode === 'increase' && (
            <div className="relative">
              <input
                type="number"
                min={1}
                disabled={autoBetActive}
                aria-label="Increase bet on loss percent"
                value={config.onLossPercent}
                onChange={(e) =>
                  onChange({
                    ...config,
                    onLossPercent: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-8 px-2 pr-6 rounded bg-[#181B23] border border-[#2B303E] font-mono text-[#F3F4F6] tabular-nums"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5]">%</span>
            </div>
          )}
        </div>
      </div>

      {/* Stop on Profit / Loss */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="stop-profit-input" className="text-[#9CA3AF] font-medium block">
            Stop on Profit ($)
          </label>
          <input
            id="stop-profit-input"
            type="number"
            min={0}
            step={1}
            disabled={autoBetActive}
            value={config.stopOnProfit}
            onChange={(e) =>
              onChange({
                ...config,
                stopOnProfit: Math.max(0, Number(e.target.value) || 0),
              })
            }
            placeholder="0 (Off)"
            className="w-full h-8 px-2.5 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6] tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="stop-loss-input" className="text-[#9CA3AF] font-medium block">
            Stop on Loss ($)
          </label>
          <input
            id="stop-loss-input"
            type="number"
            min={0}
            step={1}
            disabled={autoBetActive}
            value={config.stopOnLoss}
            onChange={(e) =>
              onChange({
                ...config,
                stopOnLoss: Math.max(0, Number(e.target.value) || 0),
              })
            }
            placeholder="0 (Off)"
            className="w-full h-8 px-2.5 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6] tabular-nums"
          />
        </div>
      </div>
    </div>
  );
};
