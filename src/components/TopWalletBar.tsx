import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, Wallet } from 'lucide-react';
import type { ClientUser, WalletType } from '../types';
import { SmartBalanceIcon, WalletCurrencyMark } from './SmartBalanceIcon';

interface TopWalletBarProps {
  user: ClientUser;
  selectedWallet: WalletType;
  onSelectWallet: (wallet: WalletType) => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  compact?: boolean;
}

function formatWalletUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (safe > 0 && safe < 0.01) {
    return `$${safe.toFixed(4)}`;
  }
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function TopWalletBar({
  user,
  selectedWallet,
  onSelectWallet,
  onOpenWallet,
  compact = false,
}: TopWalletBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  const mainBal = user.balances.USDT || 0;
  const rainBal = user.rainBalanceUsdt || 0;
  const bonusBal = user.bonusBalanceUsdt || 0;

  const rainLeft = Math.max(0, user.rainWagerRemainingUsd || 0);
  const rainTarget = Math.max(user.rainWagerTargetUsd || 0, rainLeft);
  const rainPct =
    rainTarget > 0
      ? Math.min(100, (Math.max(0, rainTarget - rainLeft) / rainTarget) * 100)
      : 100;

  const bonusLeft = Math.max(0, user.bonusWagerRemainingUsd || 0);
  const bonusTarget = Math.max(user.bonusWagerTargetUsd || 0, bonusLeft);
  const bonusPct =
    bonusTarget > 0
      ? Math.min(100, (Math.max(0, bonusTarget - bonusLeft) / bonusTarget) * 100)
      : 100;

  const wallets: {
    id: WalletType;
    label: string;
    balance: number;
    progressPct: number;
    statusHint: string;
    activeClass: string;
    iconActiveClass: string;
    balActiveClass: string;
    barClass: string;
    depositBtnClass: string;
  }[] = [
    {
      id: 'main',
      label: 'Main',
      balance: mainBal,
      progressPct: 100,
      statusHint: '0x Wager',
      activeClass:
        'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500/65 text-amber-900 dark:text-amber-200 shadow-xs',
      iconActiveClass: 'text-amber-600 dark:text-amber-400',
      balActiveClass: 'text-amber-800 dark:text-amber-300',
      barClass: 'bg-amber-400',
      depositBtnClass:
        'bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950',
    },
    {
      id: 'rain',
      label: 'Rain',
      balance: rainBal,
      progressPct: rainPct,
      statusHint: rainLeft > 0.005 ? `${rainPct.toFixed(0)}% Wager` : 'Unlocked',
      activeClass:
        'bg-sky-500/15 dark:bg-sky-500/20 border-sky-500/65 text-sky-900 dark:text-sky-200 shadow-xs',
      iconActiveClass: 'text-sky-600 dark:text-sky-400',
      balActiveClass: 'text-sky-800 dark:text-sky-300',
      barClass: 'bg-sky-400',
      depositBtnClass:
        'bg-gradient-to-r from-sky-400 via-cyan-400 to-blue-600 text-slate-950',
    },
    {
      id: 'bonus',
      label: 'Bonus',
      balance: bonusBal,
      progressPct: bonusPct,
      statusHint: bonusLeft > 0.005 ? `${bonusPct.toFixed(0)}% Wager` : 'Unlocked',
      activeClass:
        'bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/65 text-rose-900 dark:text-rose-200 shadow-xs',
      iconActiveClass: 'text-rose-600 dark:text-rose-400',
      balActiveClass: 'text-rose-800 dark:text-rose-300',
      barClass: 'bg-rose-400',
      depositBtnClass:
        'bg-gradient-to-r from-rose-500 via-red-500 to-orange-500 text-white',
    },
  ];

  const activeWalletObj = wallets.find((w) => w.id === selectedWallet) || wallets[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const openCashier = (tab: 'deposit' | 'withdraw') => {
    setOpen(false);
    onOpenWallet(tab);
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex min-w-0 items-center ${compact ? 'w-full justify-between gap-2' : 'gap-2'}`}
    >
      {/* Collapsible active wallet trigger */}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        title={`${activeWalletObj.label} Wallet (${activeWalletObj.statusHint}) — tap to switch wallet`}
        className={`group flex min-h-11 min-w-0 cursor-pointer items-center rounded-xl border border-stone-200/90 bg-white/95 pl-1.5 pr-2.5 py-1.5 text-left shadow-xs transition-all hover:border-[var(--wallet-accent-strong)] dark:border-white/[0.1] dark:bg-[#141317]/95 ${
          compact ? 'flex-1 gap-2' : 'shrink-0 gap-2.5'
        }`}
      >
        <SmartBalanceIcon
          walletType={activeWalletObj.id}
          balance={activeWalletObj.balance}
          progressPct={activeWalletObj.progressPct}
          size={compact ? 'md' : 'lg'}
          active
        />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="flex items-center gap-1 truncate font-mono text-[10.5px] text-stone-500 dark:text-stone-400">
            <span className="truncate">{activeWalletObj.label} Wallet</span>
            <span aria-hidden="true">·</span>
            <span className={`truncate ${activeWalletObj.iconActiveClass}`}>
              {activeWalletObj.statusHint}
            </span>
          </span>
          <span
            className={`block truncate font-mono font-extrabold tabular-nums text-stone-900 dark:text-white ${
              compact ? 'text-base font-black' : 'text-[15px]'
            }`}
          >
            {formatWalletUsd(activeWalletObj.balance)}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Header quick actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => openCashier('deposit')}
          title="Open deposit window with QR code"
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-bold shadow-sm transition-all hover:brightness-105 ${activeWalletObj.depositBtnClass} ${
            compact ? 'px-2.5 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
          }`}
        >
          <ArrowDownToLine className="h-3.5 w-3.5 shrink-0" />
          <span>Deposit</span>
        </button>
        {!compact && (
          <button
            type="button"
            onClick={() => openCashier('withdraw')}
            title="Open withdraw window"
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-stone-100 px-3 py-2.5 text-xs font-bold text-stone-700 shadow-xs transition-colors hover:bg-stone-200 dark:border-white/[0.1] dark:bg-[#1F1D22] dark:text-stone-200 dark:hover:bg-[#28252C]"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5 shrink-0 text-rose-500" />
            <span>Withdraw</span>
          </button>
        )}
      </div>

      {/* Collapsible dropdown wallet switcher */}
      {open && (
        <div
          id={panelId}
          className={`animate-wallet-switcher-in absolute top-full z-50 mt-2 overflow-hidden rounded-2xl border border-stone-200 bg-white p-2 shadow-2xl dark:border-white/[0.1] dark:bg-[#18171A] ${
            compact ? 'left-0 right-0' : 'right-0 w-[21rem]'
          }`}
          role="group"
          aria-label="Select active playing wallet"
        >
          <div className="flex items-center justify-between px-2 pb-2 pt-1">
            <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Switch wallet
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-stone-400 dark:text-stone-500">
              <Wallet className="h-3 w-3" />
              3 vaults
            </span>
          </div>

          <div className="space-y-1.5">
            {wallets.map((w) => {
              const isActive = selectedWallet === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onSelectWallet(w.id);
                    setOpen(false);
                  }}
                  title={`Switch to ${w.label} Wallet (${formatWalletUsd(w.balance)} USDT)`}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left transition-all ${
                    isActive
                      ? w.activeClass
                      : 'border-stone-200/70 bg-white/80 text-stone-700 hover:bg-stone-50 dark:border-transparent dark:bg-[#1B1A1E]/85 dark:text-stone-300 dark:hover:bg-[#252329]'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <WalletCurrencyMark walletType={w.id} />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold">{w.label} Wallet</span>
                        <span className="block truncate font-mono text-[10px] opacity-75">
                          {w.statusHint}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`font-mono text-xs font-bold tabular-nums ${
                          isActive ? w.balActiveClass : 'text-stone-900 dark:text-stone-100'
                        }`}
                      >
                        {formatWalletUsd(w.balance)}
                      </span>
                      {isActive && (
                        <Check className={`h-3.5 w-3.5 ${w.iconActiveClass}`} aria-hidden="true" />
                      )}
                    </span>
                  </span>
                  {w.id !== 'main' && (
                    <span className="mt-2 block h-1 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/[0.08]">
                      <span
                        className={`block h-full rounded-full transition-all ${w.barClass}`}
                        style={{ width: `${w.progressPct}%` }}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-stone-200/80 pt-2 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => openCashier('deposit')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-3 py-2 text-[11px] font-bold text-stone-950 transition-all hover:brightness-105"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              Deposit
            </button>
            <button
              type="button"
              onClick={() => openCashier('withdraw')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-100 px-3 py-2 text-[11px] font-bold text-stone-700 transition-colors hover:bg-stone-200 dark:border-white/[0.1] dark:bg-[#1F1D22] dark:text-stone-200 dark:hover:bg-[#28252C]"
            >
              <ArrowUpFromLine className="h-3.5 w-3.5 text-rose-500" />
              Withdraw
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
