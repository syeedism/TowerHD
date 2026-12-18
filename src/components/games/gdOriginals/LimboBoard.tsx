import React, { useEffect, useRef, useState } from 'react';
import type { BoardRecentBet } from './types';

export interface LimboBoardProps {
  targetMultiplier: number;
  resultMultiplier: number | null;
  lastWon: boolean | null;
  lastProfit: number | null;
  isAnimating: boolean;
  roundId: number;
  instantMode: boolean;
  recentBets: BoardRecentBet[];
  houseEdgePercent?: number;
  currencySymbol?: string;
  onAnimationComplete: () => void;
  onSelectBetToVerify: (bet: BoardRecentBet) => void;
}

export const LimboBoard: React.FC<LimboBoardProps> = ({
  targetMultiplier,
  resultMultiplier,
  lastWon,
  lastProfit,
  isAnimating,
  roundId,
  instantMode,
  recentBets,
  houseEdgePercent = 1.0,
  currencySymbol = '$',
  onAnimationComplete,
  onSelectBetToVerify,
}) => {
  const rtpPercent = Math.max(85, Math.min(99.9, 100 - houseEdgePercent));
  const [displayMult, setDisplayMult] = useState<number>(1.0);
  const [settled, setSettled] = useState<boolean>(true);
  const rafRef = useRef<number | null>(null);
  const completeCbRef = useRef(onAnimationComplete);
  completeCbRef.current = onAnimationComplete;

  useEffect(() => {
    if (roundId === 0 || resultMultiplier === null) return;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (instantMode) {
      setDisplayMult(resultMultiplier);
      setSettled(true);
      completeCbRef.current();
      return;
    }

    setSettled(false);
    const startVal = 1.0;
    const endVal = resultMultiplier;
    const duration = Math.min(720, Math.max(320, 320 + Math.log10(Math.max(1, endVal)) * 180));
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Smooth exponential climb matching Limbo tension
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + (endVal - startVal) * eased;
      setDisplayMult(current);

      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplayMult(endVal);
        setSettled(true);
        rafRef.current = null;
        completeCbRef.current();
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [roundId, resultMultiplier, instantMode]);

  const progressToTarget = Math.min(
    100,
    Math.max(
      0,
      targetMultiplier <= 1.01
        ? 100
        : ((Math.log(Math.max(1, displayMult)) / Math.log(Math.max(1.01, targetMultiplier))) * 100)
    )
  );

  const hasReachedTarget = displayMult >= targetMultiplier && resultMultiplier !== null;
  const isBust = settled && resultMultiplier !== null && lastWon === false;
  const isWin = settled && resultMultiplier !== null && lastWon === true;

  return (
    <div className="relative flex flex-col justify-between gap-4 p-5 min-h-[270px] h-full overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(238,101,30,0.08),transparent_65%),#121418]">
      {/* Side Vertical Energy Rails */}
      <div className="pointer-events-none absolute left-3 top-14 bottom-12 w-1 rounded-full bg-[#1F232C] overflow-hidden" aria-hidden="true">
        <div
          style={{ height: `${progressToTarget}%` }}
          className={`absolute bottom-0 left-0 right-0 transition-all duration-75 ${
            isBust ? 'bg-[#E0342F]' : 'bg-gradient-to-t from-[#EE651E] to-[#F4C424]'
          }`}
        />
      </div>
      <div className="pointer-events-none absolute right-3 top-14 bottom-12 w-1 rounded-full bg-[#1F232C] overflow-hidden" aria-hidden="true">
        <div
          style={{ height: `${progressToTarget}%` }}
          className={`absolute bottom-0 left-0 right-0 transition-all duration-75 ${
            isBust ? 'bg-[#E0342F]' : 'bg-gradient-to-t from-[#EE651E] to-[#F4C424]'
          }`}
        />
      </div>

      {/* Recent Multipliers Strip */}
      <div className="flex items-center justify-between gap-3 z-10">
        <span className="text-xs font-medium text-[#8B93A3] shrink-0">Recent Results</span>
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 justify-end flex-1">
          {recentBets.length === 0 ? (
            <span className="text-xs text-[#5E6573]">Aim for your target</span>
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

      {/* Central Limbo Multiplier Stage */}
      <div className="relative flex-1 flex flex-col items-center justify-center py-4 z-10">
        {/* Subtle geometric hourglass vector backdrop */}
        <svg
          viewBox="0 0 80 120"
          className="pointer-events-none absolute w-28 h-40 opacity-[0.06]"
          aria-hidden="true"
        >
          <path
            d="M16 8H64L44 58L64 112H16L36 58L16 8Z"
            fill="none"
            stroke={isBust ? '#E0342F' : '#F4C424'}
            strokeWidth="5"
          />
        </svg>

        {isWin && (
          <div
            key={`wave-${roundId}`}
            className="pointer-events-none absolute w-36 h-36 rounded-full border-2 border-[#F4C424]/50 animate-gd-shockwave"
            aria-hidden="true"
          />
        )}

        <div
          key={`res-${roundId}-${settled ? 'done' : 'run'}`}
          className={`flex flex-col items-center ${
            isWin ? 'animate-gd-win-pop' : isBust ? 'animate-gd-shake' : ''
          }`}
        >
          <div
            className={`font-mono text-5xl sm:text-7xl font-bold tabular-nums tracking-tight transition-colors duration-100 ${
              resultMultiplier === null
                ? 'text-[#E5E7EB]'
                : isBust
                  ? 'text-[#E0342F]'
                  : hasReachedTarget || isWin
                    ? 'text-[#F8D44C] drop-shadow-[0_0_28px_rgba(244,196,36,0.38)]'
                    : 'text-[#F3F4F6]'
            }`}
          >
            {displayMult.toFixed(2)}×
          </div>

          <div className="mt-2 text-xs font-medium tabular-nums">
            {resultMultiplier === null ? (
              <span className="text-[#8B93A3]">
                Target {targetMultiplier.toFixed(2)}× · Win Chance {Math.min(98, rtpPercent / Math.max(1.01, targetMultiplier)).toFixed(2)}%
              </span>
            ) : !settled && isAnimating ? (
              <span className="text-[#EE651E]">Ascending toward {targetMultiplier.toFixed(2)}×</span>
            ) : isWin ? (
              <span className="text-[#F8D44C]">
                Target Hit · +{currencySymbol}{(lastProfit ?? 0).toFixed(2)}
              </span>
            ) : (
              <span className="text-[#E0342F]">
                Busted below {targetMultiplier.toFixed(2)}×
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Target Threshold Meter */}
      <div className="px-4 z-10">
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#7E8696] mb-1.5">
          <span>1.00×</span>
          <span className="text-[#D4D9E3]">Target: {targetMultiplier.toFixed(2)}×</span>
          <span>{Math.round(progressToTarget)}%</span>
        </div>
        <div className="h-2 rounded-full surface-recessed overflow-hidden border border-[#242832]">
          <div
            style={{ width: `${progressToTarget}%` }}
            className={`h-full rounded-full transition-all duration-75 ${
              isBust
                ? 'bg-[#E0342F]'
                : hasReachedTarget
                  ? 'bg-gradient-to-r from-[#EE651E] via-[#F4C424] to-[#FFE27A]'
                  : 'bg-gradient-to-r from-[#E0342F] to-[#EE651E]'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
