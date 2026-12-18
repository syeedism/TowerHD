import { useState } from 'react';

interface PlaceBetButtonProps {
  onClick: () => void;
  disabled: boolean;
  betAmount: number;
  batchCount: 1 | 5;
  isAutoRunning: boolean;
  signedIn: boolean;
}

const LOGO_URL = '/assets/aistudio/1797083378671_bf045f2e.jpg';

export function PlaceBetButton({
  onClick,
  disabled,
  betAmount,
  batchCount,
  isAutoRunning,
  signedIn,
}: PlaceBetButtonProps) {
  const [imgError, setImgError] = useState(false);

  const totalCost = Math.round(betAmount * batchCount * 100) / 100;
  const label = !signedIn
    ? 'Sign In to Place Bet'
    : isAutoRunning
      ? 'Auto Bet Running'
      : batchCount > 1
        ? `Place Bet (${batchCount}×)`
        : 'Place Bet';

  return (
    <div className="w-full flex justify-center">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={`group relative w-full max-w-[440px] min-h-[54px] rounded-xl p-[2px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
          disabled
            ? 'cursor-not-allowed opacity-60 translate-y-[2px]'
            : 'cursor-pointer hover:-translate-y-[1px] active:translate-y-[4px]'
        }`}
        style={{
          background: disabled
            ? 'linear-gradient(90deg, #272730 0%, #32323d 50%, #272730 100%)'
            : 'linear-gradient(90deg, #d92b2b 0%, #f5b81d 22%, #fde047 50%, #f5b81d 78%, #e85d1a 100%)',
          boxShadow: disabled
            ? '0 2px 0 #18181f'
            : '0 6px 0 #8a4b08, 0 14px 28px rgba(245, 184, 29, 0.22)',
        }}
      >
        <div
          className={`relative w-full h-full min-h-[50px] rounded-[10px] overflow-hidden px-5 py-2 flex items-center justify-between gap-4 ${
            disabled ? 'bg-[#1c1c23] text-stone-400' : 'text-[#0d0d10]'
          }`}
          style={
            !disabled
              ? {
                  background: 'linear-gradient(180deg, #fcd34d 0%, #f5b81d 48%, #d99b0b 100%)',
                }
              : undefined
          }
        >
          {!disabled && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-[#d92b2b] to-[#d92b2b]/0 opacity-90"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-2.5 bg-gradient-to-l from-[#e85d1a] to-[#e85d1a]/0 opacity-90"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-0 h-[1.5px] bg-white/55 rounded-full"
              />
              <span
                aria-hidden="true"
                className="logo-sheen-sweep pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/70 to-transparent opacity-0"
              />
            </>
          )}

          <div
            className="relative z-10 w-9 h-9 shrink-0 flex items-center justify-center transition-transform duration-200 group-hover:[transform:perspective(420px)_rotateY(18deg)_rotateX(-6deg)_scale(1.08)]"
            style={{
              filter: disabled ? 'grayscale(0.8)' : 'drop-shadow(0 3px 5px rgba(0,0,0,0.45))',
            }}
          >
            <div
              className="w-9 h-9 overflow-hidden bg-[#141418] border border-black/40 flex items-center justify-center"
              style={{
                clipPath: 'polygon(50% 0%, 96% 25%, 96% 75%, 50% 100%, 4% 75%, 4% 25%)',
              }}
            >
              {!imgError ? (
                <img
                  src={LOGO_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover scale-110"
                />
              ) : (
                <span className="text-[11px] font-mono font-bold text-[#f5b81d]">CD</span>
              )}
            </div>
          </div>

          <span className="relative z-10 font-display font-bold text-base sm:text-[17px] tracking-wide whitespace-nowrap">
            {label}
          </span>

          <span
            className={`relative z-10 font-mono tabular-nums text-xs sm:text-sm font-bold px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 ${
              disabled
                ? 'bg-black/25 text-stone-400'
                : 'bg-[#0d0d10]/90 text-[#f5b81d] border border-black/20'
            }`}
          >
            {totalCost.toFixed(2)} USDT
          </span>
        </div>
      </button>
    </div>
  );
}
