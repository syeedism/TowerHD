import React from 'react';
import { Coins, Hourglass, Layers } from 'lucide-react';
import { RISK_CONFIGS, formatCurrency, formatMultiplier } from '../game/towerEngine';
import type { RiskLevel, RoundStatus } from '../types/game';

interface BetPanelProps {
  betAmount: number;
  onChangeBetAmount: (val: number) => void;
  balance: number;
  risk: RiskLevel;
  onChangeRisk: (risk: RiskLevel) => void;
  status: RoundStatus;
  floorsCleared: number;
  currentMultiplier: number;
  nextMultiplier: number;
  onPlaceBet: () => void;
  onCashOut: () => void;
  autoBetActive: boolean;
}

const PRESETS = [1, 5, 10, 25, 100];
const RISK_LIST: RiskLevel[] = ['low', 'medium', 'high', 'extreme'];

export const BetPanel: React.FC<BetPanelProps> = ({
  betAmount,
  onChangeBetAmount,
  balance,
  risk,
  onChangeRisk,
  status,
  floorsCleared,
  currentMultiplier,
  nextMultiplier,
  onPlaceBet,
  onCashOut,
  autoBetActive,
}) => {
  const isPlaying = status === 'playing';
  const canCashOut = isPlaying && floorsCleared > 0 && !autoBetActive;
  const canPlaceBet = !isPlaying && !autoBetActive && betAmount > 0 && betAmount <= balance;
  const cfg = RISK_CONFIGS[risk];

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      onChangeBetAmount(0);
      return;
    }
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onChangeBetAmount(Math.round(parsed * 100) / 100);
    }
  };

  const handleHalf = () => {
    onChangeBetAmount(Math.max(0.1, Math.round((betAmount / 2) * 100) / 100));
  };

  const handleDouble = () => {
    const next = Math.min(balance, Math.round(betAmount * 2 * 100) / 100);
    onChangeBetAmount(Math.max(0.1, next));
  };

  const handleMax = () => {
    onChangeBetAmount(Math.max(0, Math.floor(balance * 100) / 100));
  };

  return (
    <div className="space-y-4">
      {/* Primary Signature Aurelia Gold + Crimson/Amber Wing CTA Button */}
      {isPlaying ? (
        <button
          type="button"
          disabled={!canCashOut}
          onClick={onCashOut}
          data-testid="primary-bet-cta"
          className={`relative w-full h-14 rounded-xl overflow-hidden flex items-center justify-center gap-2.5 font-bold tracking-wide transition-all cursor-pointer disabled:cursor-not-allowed ${
            canCashOut
              ? 'bg-gradient-to-b from-[#F9D44A] via-[#ECC02C] to-[#D49F16] text-[#14110B] shadow-[0_6px_24px_rgba(245,196,56,0.32)] hover:brightness-105 active:scale-[0.99]'
              : 'bg-[#212430] text-[#8E95A5] border border-[#2F3444]'
          }`}
        >
          {/* Left crimson facet */}
          {canCashOut && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-0 bottom-0 w-9 bg-[#D92D3A]"
              style={{ clipPath: 'polygon(0 0, 62% 0, 100% 50%, 62% 100%, 0 100%)' }}
            />
          )}
          {/* Right burnt-orange facet */}
          {canCashOut && (
            <span
              aria-hidden="true"
              className="absolute right-0 top-0 bottom-0 w-9 bg-[#E56B1F]"
              style={{ clipPath: 'polygon(38% 0, 100% 0, 100% 100%, 38% 100%, 0 50%)' }}
            />
          )}
          {canCashOut && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-24 bg-white/25 animate-gold-shimmer"
            />
          )}
          <span className="relative z-10 inline-flex items-center gap-2 text-sm sm:text-base uppercase font-extrabold">
            {canCashOut ? (
              <>
                <Coins className="w-4 h-4" aria-hidden="true" />
                <span>CASH OUT</span>
                <span className="px-2 py-0.5 rounded bg-black/20 font-mono text-xs sm:text-sm tabular-nums">
                  {formatCurrency(betAmount * currentMultiplier)}
                </span>
              </>
            ) : (
              <>
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>PICK A TILE ON FLOOR 1</span>
              </>
            )}
          </span>
        </button>
      ) : (
        <button
          type="button"
          disabled={!canPlaceBet}
          onClick={onPlaceBet}
          data-testid="primary-bet-cta"
          className="relative w-full h-14 rounded-xl overflow-hidden flex items-center justify-center gap-2.5 bg-gradient-to-b from-[#F9D44A] via-[#ECC02C] to-[#D49F16] text-[#14110B] font-extrabold tracking-wide shadow-[0_6px_24px_rgba(245,196,56,0.28)] hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {/* Left crimson geometric wing matching reference */}
          <span
            aria-hidden="true"
            className="absolute left-0 top-0 bottom-0 w-9 bg-[#D92D3A]"
            style={{ clipPath: 'polygon(0 0, 62% 0, 100% 50%, 62% 100%, 0 100%)' }}
          />
          {/* Right burnt-orange geometric wing matching reference */}
          <span
            aria-hidden="true"
            className="absolute right-0 top-0 bottom-0 w-9 bg-[#E56B1F]"
            style={{ clipPath: 'polygon(38% 0, 100% 0, 100% 100%, 38% 100%, 0 50%)' }}
          />
          <span className="relative z-10 inline-flex items-center gap-2 text-sm sm:text-base uppercase">
            <Hourglass className="w-4 h-4" aria-hidden="true" />
            <span>{autoBetActive ? 'AUTO BET RUNNING' : 'PLACE BET'}</span>
            <span className="px-2 py-0.5 rounded bg-black/15 font-mono text-xs sm:text-sm tabular-nums">
              {formatCurrency(betAmount)}
            </span>
          </span>
        </button>
      )}

      {/* Active Round Quick Preview */}
      {isPlaying && (
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#1A1D26] border border-[#272B38] p-2.5 text-xs">
          <div>
            <span className="text-[#8E95A5] block">Current Payout</span>
            <span className="font-mono font-bold text-[#F5C438] tabular-nums">
              {floorsCleared > 0
                ? formatCurrency(betAmount * currentMultiplier)
                : formatCurrency(betAmount)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[#8E95A5] block">Next Floor</span>
            <span className="font-mono font-bold text-[#34D399] tabular-nums">
              {formatMultiplier(nextMultiplier)} ({formatCurrency(betAmount * nextMultiplier)})
            </span>
          </div>
        </div>
      )}

      {/* Bet Amount Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label htmlFor="bet-amount-input" className="text-xs font-medium text-[#9CA3AF]">
            Bet Amount
          </label>
          <div className="flex items-center gap-1 flex-wrap">
            {PRESETS.map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={isPlaying || autoBetActive || amt > balance}
                onClick={() => onChangeBetAmount(amt)}
                className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  betAmount === amt
                    ? 'bg-[#F5C438]/20 text-[#F5C438] border border-[#F5C438]/50'
                    : 'bg-[#1D202A] text-[#C5CAD6] border border-[#2A2E3C] hover:border-[#3D4357]'
                }`}
              >
                ${amt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-[#F5C438]">
              $
            </span>
            <input
              id="bet-amount-input"
              type="number"
              min="0.10"
              step="0.25"
              disabled={isPlaying || autoBetActive}
              value={betAmount === 0 ? '' : betAmount}
              onChange={handleInputChange}
              className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#111318] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-sm font-semibold text-[#F3F4F6] tabular-nums disabled:opacity-60"
            />
          </div>
          <button
            type="button"
            disabled={isPlaying || autoBetActive}
            onClick={handleHalf}
            aria-label="Halve bet amount"
            className="h-10 px-3 rounded-lg bg-[#1C1F28] border border-[#2C303E] hover:border-[#F5C438]/50 text-xs font-mono font-semibold text-[#E5E7EB] transition-colors cursor-pointer disabled:opacity-40"
          >
            ½
          </button>
          <button
            type="button"
            disabled={isPlaying || autoBetActive}
            onClick={handleDouble}
            aria-label="Double bet amount"
            className="h-10 px-3 rounded-lg bg-[#1C1F28] border border-[#2C303E] hover:border-[#F5C438]/50 text-xs font-mono font-semibold text-[#E5E7EB] transition-colors cursor-pointer disabled:opacity-40"
          >
            2×
          </button>
          <button
            type="button"
            disabled={isPlaying || autoBetActive}
            onClick={handleMax}
            aria-label="Set maximum bet amount"
            className="h-10 px-3 rounded-lg bg-[#1C1F28] border border-[#2C303E] hover:border-[#F5C438]/50 text-xs font-semibold text-[#E5E7EB] transition-colors cursor-pointer disabled:opacity-40"
          >
            Max
          </button>
        </div>

        {betAmount > balance && (
          <p className="text-xs text-[#FF6B76]">
            Bet exceeds available balance ({formatCurrency(balance)}).
          </p>
        )}
      </div>

      {/* Risk Level Selector matching reference */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#9CA3AF]">Risk Level</span>
          <span className="text-xs text-[#8E95A5] truncate">{cfg.subtitle}</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 bg-[#101217] p-1 rounded-lg border border-[#232734]">
          {RISK_LIST.map((r) => {
            const active = r === risk;
            const isExtreme = r === 'extreme';
            return (
              <button
                key={r}
                type="button"
                disabled={isPlaying || autoBetActive}
                onClick={() => onChangeRisk(r)}
                className={`py-2 px-1 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                  active
                    ? isExtreme
                      ? 'bg-[#2C1418] text-[#FF8891] border border-[#D92D3A]'
                      : 'bg-[#242014] text-[#F5C438] border border-[#F5C438]/70'
                    : 'text-[#8E95A5] hover:text-[#E5E7EB] border border-transparent'
                }`}
              >
                {RISK_CONFIGS[r].label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
