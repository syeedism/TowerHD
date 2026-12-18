import React from 'react';
import { soundFX } from '../../../lib/sound';
import type { BoardRecentBet } from './types';

export interface DiceBoardProps {
  target: number; // 2.00 - 98.00
  mode: 'over' | 'under';
  lastRoll: number | null;
  lastWon: boolean | null;
  lastProfit: number | null;
  isRolling: boolean;
  rollCount: number;
  instantMode: boolean;
  recentBets: BoardRecentBet[];
  houseEdgePercent?: number;
  currencySymbol?: string;
  onChangeTarget: (val: number) => void;
  onSelectBetToVerify: (bet: BoardRecentBet) => void;
}

export const DiceBoard: React.FC<DiceBoardProps> = ({
  target,
  mode,
  lastRoll,
  lastWon,
  lastProfit,
  isRolling,
  rollCount,
  instantMode,
  recentBets,
  houseEdgePercent = 1.0,
  currencySymbol = '$',
  onChangeTarget,
  onSelectBetToVerify,
}) => {
  const winChance = mode === 'over' ? Number((100 - target).toFixed(2)) : Number(target.toFixed(2));
  const rtpPercent = Math.max(85, Math.min(99.9, 100 - houseEdgePercent));
  const multiplier = Number((rtpPercent / Math.max(0.01, winChance)).toFixed(4));

  const markerPercent = lastRoll !== null ? Math.min(99.99, Math.max(0, lastRoll)) : target;

  return (
    <div className="flex flex-col justify-between gap-5 p-5 min-h-[270px] h-full bg-[radial-gradient(ellipse_at_top,rgba(244,196,36,0.06),transparent_65%),#121418]">
      {/* Recent Roll History Strip */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[#8B93A3] shrink-0">Recent Rolls</span>
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 justify-end flex-1">
          {recentBets.length === 0 ? (
            <span className="text-xs text-[#5E6573]">Place a bet to roll</span>
          ) : (
            recentBets.slice(0, 12).map((bet) => (
              <button
                key={bet.id}
                type="button"
                onClick={() => onSelectBetToVerify(bet)}
                title="Click to verify fairness proof"
                className={`px-2 py-0.5 rounded-md font-mono text-xs tabular-nums font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  bet.won
                    ? 'bg-[#F4C424]/15 text-[#F8D44C] hover:bg-[#F4C424]/25 border border-[#F4C424]/30'
                    : 'bg-[#22252D] text-[#9BA3B2] hover:text-white border border-[#2F3440]'
                }`}
              >
                {bet.outcomeDisplay}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Center Readout Stage */}
      <div className="flex flex-col items-center justify-center py-2">
        <div
          key={rollCount}
          className={`relative flex flex-col items-center justify-center ${
            lastRoll !== null && !isRolling
              ? lastWon
                ? 'animate-gd-win-pop'
                : 'animate-gd-shake'
              : ''
          }`}
        >
          {lastWon && !isRolling && lastRoll !== null && (
            <div
              className="pointer-events-none absolute w-28 h-28 rounded-full border-2 border-[#F4C424]/50 animate-gd-shockwave"
              aria-hidden="true"
            />
          )}

          <div
            className={`font-mono text-5xl sm:text-6xl font-bold tabular-nums tracking-tight transition-colors duration-150 ${
              lastRoll === null
                ? 'text-[#E5E7EB]'
                : lastWon
                  ? 'text-[#F8D44C] drop-shadow-[0_0_24px_rgba(244,196,36,0.35)]'
                  : 'text-[#E0342F]'
            }`}
          >
            {lastRoll !== null ? lastRoll.toFixed(2) : target.toFixed(2)}
          </div>

          <div className="mt-1.5 flex items-center gap-2 text-xs font-medium tabular-nums">
            {lastRoll === null ? (
              <span className="text-[#8B93A3]">
                {mode === 'over' ? `Roll Over ${target.toFixed(2)}` : `Roll Under ${target.toFixed(2)}`} · {multiplier.toFixed(2)}×
              </span>
            ) : lastWon ? (
              <span className="text-[#F8D44C]">
                Win · +{currencySymbol}{(lastProfit ?? 0).toFixed(2)} ({multiplier.toFixed(2)}×)
              </span>
            ) : (
              <span className="text-[#E0342F]">
                Miss · Target {mode === 'over' ? '>' : '<'} {target.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tactile Sculpted Slider Track */}
      <div className="pt-7 pb-2 px-2">
        <div className="relative">
          {/* Floating Hexagonal Result Marker */}
          {lastRoll !== null && (
            <div
              className="pointer-events-none absolute -top-11 left-0 w-full"
              aria-hidden="true"
            >
              <div
                style={{
                  transform: `translateX(calc(${markerPercent}% - 26px))`,
                  transition: instantMode
                    ? 'transform 90ms cubic-bezier(0.16, 1, 0.3, 1)'
                    : 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="w-[52px] flex flex-col items-center"
              >
                <div
                  className={`px-2 py-1 rounded-md font-mono text-xs font-bold tabular-nums border shadow-lg ${
                    lastWon
                      ? 'bg-[#F4C424] text-[#111215] border-[#FFE37D]'
                      : 'bg-[#E0342F] text-white border-[#FF6B66]'
                  }`}
                >
                  {lastRoll.toFixed(2)}
                </div>
                <div
                  className={`w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent ${
                    lastWon ? 'border-t-[#F4C424]' : 'border-t-[#E0342F]'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Outer Beveled Rail */}
          <div className="relative h-11 rounded-xl surface-recessed border border-[#2A2E38] px-3 flex items-center">
            {/* Inner Dual-Zone Track */}
            <div className="relative w-full h-3 rounded-full overflow-hidden bg-[#1D2027]">
              {/* Left Segment (0 -> target) */}
              <div
                style={{ width: `${target}%` }}
                className={`absolute left-0 top-0 bottom-0 transition-colors duration-150 ${
                  mode === 'under'
                    ? 'bg-gradient-to-r from-[#EE651E] to-[#F4C424]'
                    : 'bg-gradient-to-r from-[#991B1B] to-[#E0342F]'
                }`}
              />
              {/* Right Segment (target -> 100) */}
              <div
                style={{ left: `${target}%`, right: 0 }}
                className={`absolute top-0 bottom-0 transition-colors duration-150 ${
                  mode === 'over'
                    ? 'bg-gradient-to-r from-[#F4C424] to-[#EE651E]'
                    : 'bg-gradient-to-r from-[#E0342F] to-[#991B1B]'
                }`}
              />
            </div>

            {/* Interactive Range Input */}
            <input
              type="range"
              min={2}
              max={98}
              step={1}
              value={target}
              aria-label="Dice target number"
              onChange={(e) => {
                const next = Number(e.target.value);
                onChangeTarget(next);
                soundFX.click();
              }}
              className="dice-slider absolute inset-x-3 top-0 bottom-0 w-[calc(100%-24px)] z-10"
            />
          </div>

          {/* Calibrated Scale Ticks */}
          <div className="mt-2 flex items-center justify-between px-3 font-mono text-[11px] tabular-nums text-[#6F7788]">
            <span>0</span>
            <span>25</span>
            <span>50</span>
            <span>75</span>
            <span>100</span>
          </div>
        </div>
      </div>
    </div>
  );
};
