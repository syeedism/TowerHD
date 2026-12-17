import { useEffect, useRef, useState } from 'react';
import type { WalletType } from '../types';

interface SmartBalanceIconProps {
  walletType: WalletType;
  balance: number;
  progressPct?: number;
  active?: boolean;
  size?: 'md' | 'lg' | 'xl';
}

const THEME_STYLES: Record<
  WalletType,
  {
    coreGradient: string;
    ringStroke: string;
    glowShadow: string;
    orbitColor: string;
    badgeText: string;
  }
> = {
  main: {
    coreGradient: 'from-yellow-300 via-amber-400 to-orange-500 text-stone-950',
    ringStroke: '#F59E0B',
    glowShadow: 'shadow-[0_6px_22px_-4px_rgba(245,158,11,0.55)]',
    orbitColor: 'border-amber-400/55',
    badgeText: 'text-amber-600 dark:text-amber-300',
  },
  rain: {
    coreGradient: 'from-cyan-300 via-sky-400 to-blue-600 text-slate-950',
    ringStroke: '#0EA5E9',
    glowShadow: 'shadow-[0_6px_22px_-4px_rgba(14,165,233,0.55)]',
    orbitColor: 'border-sky-400/55',
    badgeText: 'text-sky-600 dark:text-sky-300',
  },
  bonus: {
    coreGradient: 'from-rose-400 via-red-500 to-orange-500 text-white',
    ringStroke: '#F43F5E',
    glowShadow: 'shadow-[0_6px_22px_-4px_rgba(244,63,94,0.55)]',
    orbitColor: 'border-rose-400/55',
    badgeText: 'text-rose-600 dark:text-rose-300',
  },
};

export function WalletCurrencyMark({
  walletType,
  size = 'sm',
}: {
  walletType: WalletType;
  size?: 'sm' | 'md';
}) {
  const style = THEME_STYLES[walletType] || THEME_STYLES.main;
  const dimensions = size === 'md' ? 'w-6 h-6 text-xs' : 'w-4 h-4 text-[10px]';

  return (
    <span
      className={`${dimensions} inline-flex items-center justify-center rounded-full bg-gradient-to-br ${style.coreGradient} font-mono font-black shrink-0`}
      aria-hidden="true"
    >
      ₮
    </span>
  );
}

export function SmartBalanceIcon({
  walletType,
  balance,
  progressPct = 100,
  active = true,
  size = 'lg',
}: SmartBalanceIconProps) {
  const prevBalanceRef = useRef<number>(balance);
  const [bumping, setBumping] = useState(false);

  useEffect(() => {
    if (Math.abs(balance - prevBalanceRef.current) > 0.00005) {
      prevBalanceRef.current = balance;
      setBumping(true);
      const t = setTimeout(() => setBumping(false), 620);
      return () => clearTimeout(t);
    }
    prevBalanceRef.current = balance;
  }, [balance]);

  const style = THEME_STYLES[walletType] || THEME_STYLES.main;
  const clampedPct = Math.max(4, Math.min(100, Number.isFinite(progressPct) ? progressPct : 100));

  const outerDim =
    size === 'md' ? 'w-9 h-9' : size === 'xl' ? 'w-14 h-14' : 'w-12 h-12';
  const innerDim =
    size === 'md' ? 'w-6.5 h-6.5' : size === 'xl' ? 'w-10 h-10' : 'w-8.5 h-8.5';
  const glyphSize =
    size === 'md' ? 'text-xs' : size === 'xl' ? 'text-lg' : 'text-base';

  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedPct / 100) * circumference;

  return (
    <div
      className={`relative ${outerDim} shrink-0 flex items-center justify-center select-none ${
        bumping ? 'animate-balance-bump' : ''
      }`}
      aria-hidden="true"
    >
      {/* Subtle breathing aura when active */}
      {active && (
        <span
          className={`absolute inset-0 rounded-2xl border ${style.orbitColor} animate-balance-orbit pointer-events-none`}
        />
      )}

      {/* Smart progress ring (wager clearance for Rain/Bonus, full vault ring for Main) */}
      <svg
        viewBox="0 0 48 48"
        className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
      >
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="text-stone-300/60 dark:text-white/10"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={style.ringStroke}
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>

      {/* Core glowing metallic USDT emblem */}
      <div
        className={`relative ${innerDim} rounded-xl bg-gradient-to-br ${style.coreGradient} ${style.glowShadow} flex items-center justify-center font-mono font-black overflow-hidden transition-transform duration-200 ${
          active ? 'scale-100' : 'scale-95 opacity-90'
        }`}
      >
        <span className={`${glyphSize} leading-none drop-shadow-xs`}>₮</span>
        <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-shimmer-sweep pointer-events-none" />
      </div>

      {/* Tiny smart corner wallet badge */}
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-md bg-white dark:bg-[#141418] border border-stone-200 dark:border-white/15 flex items-center justify-center shadow-xs ${style.badgeText}`}
      >
        <span className="text-[9px] font-mono font-black leading-none">₮</span>
      </span>
    </div>
  );
}
