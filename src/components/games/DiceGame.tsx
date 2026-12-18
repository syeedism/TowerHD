import { useState } from 'react';
import { apiRequest } from '../../lib/api';
import { soundFX } from '../../lib/sound';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { BetControls } from './BetControls';
import { DiceBoard } from './gdOriginals/DiceBoard';
import type { BoardRecentBet } from './gdOriginals/types';

interface DiceGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

interface DiceRound {
  roll: number;
  won: boolean;
  payout: number;
  profit: number;
  multiplier: number;
}

export function DiceGame({
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: DiceGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;
  const [betAmount, setBetAmount] = useState('10.0000');
  const [mode, setMode] = useState<'over' | 'under'>('over');
  const [target, setTarget] = useState(50);
  const [loading, setLoading] = useState(false);
  const [rollCount, setRollCount] = useState(0);
  const [error, setError] = useState('');
  const [lastRound, setLastRound] = useState<DiceRound | null>(null);
  const [recent, setRecent] = useState<BoardRecentBet[]>([]);

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 1));
  const rtpPct = Math.round((100 - edgePct) * 100) / 100;
  const clampedTarget = Math.min(98, Math.max(2, target));
  const winChance = mode === 'under' ? clampedTarget : Math.round((99.99 - clampedTarget) * 100) / 100;
  const multiplier = Math.max(1.01, Math.floor((rtpPct / winChance) * 10000) / 10000);
  const numericBet = Number(betAmount) || 0;
  const projectedPayout = numericBet * multiplier;

  const handleRoll = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLoading(true);
    try {
      soundFX.click();
      const res = await apiRequest<{
        roll: number;
        won: boolean;
        multiplier: number;
        payout: number;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/dice/roll', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: numericBet,
          mode,
          target: clampedTarget,
        }),
      });
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      setLastRound({
        roll: res.roll,
        won: res.won,
        payout: res.payout,
        profit: res.payout - numericBet,
        multiplier: res.multiplier,
      });
      setRollCount((n) => n + 1);
      setRecent((prev) =>
        [{ id: res.bet.id, won: res.won, outcomeDisplay: res.roll.toFixed(2) }, ...prev].slice(0, 12)
      );
      if (res.won) soundFX.win();
      else soundFX.bust();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Roll failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div
        className={`rounded-2xl border border-stone-800 overflow-hidden ${
          lastRound && !loading && !lastRound.won ? 'animate-board-shake' : ''
        }`}
      >
        <DiceBoard
          target={clampedTarget}
          mode={mode}
          lastRoll={lastRound ? lastRound.roll : null}
          lastWon={lastRound ? lastRound.won : null}
          lastProfit={lastRound ? lastRound.profit : null}
          isRolling={loading}
          rollCount={rollCount}
          instantMode={false}
          recentBets={recent}
          houseEdgePercent={edgePct}
          currencySymbol="$"
          onChangeTarget={(v) => !loading && setTarget(v)}
          onSelectBetToVerify={() => undefined}
        />
      </div>

      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_210px] gap-3.5 items-end">
          <BetControls
            user={user}
            rates={rates}
            walletType={walletType}
            setWalletType={setWalletType}
            betAmount={betAmount}
            setBetAmount={setBetAmount}
            disabled={loading}
            layout="horizontal"
          />

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {(['under', 'over'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={loading}
                  onClick={() => setMode(m)}
                  className={`py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                    mode === m
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Roll {m}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-600 dark:text-slate-400">
              <label className="flex flex-col gap-1">
                <span>Target</span>
                <input
                  type="number"
                  min={2}
                  max={98}
                  step={0.01}
                  disabled={loading}
                  value={target}
                  onChange={(e) => setTarget(Number(e.target.value))}
                  className="w-full bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-amber-500/[0.16] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </label>
              <div className="flex flex-col gap-1">
                <span>Chance</span>
                <span className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-amber-500/[0.14] font-mono text-xs tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                  {winChance.toFixed(2)}%
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span>Payout</span>
                <span className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-amber-500/[0.14] font-mono text-xs tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatCryptoAmount(projectedPayout, 'USDT')}
                </span>
              </div>
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {multiplier.toFixed(2)}x · {rtpPct.toFixed(1)}% RTP · 2.00–98.00
            </div>
          </div>

          <div className="space-y-2">
            {error && (
              <div className="text-[11px] text-rose-700 dark:text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                {error}
              </div>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={handleRoll}
              data-auto-bet-play="true"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 font-bold text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {loading ? 'Rolling...' : user ? 'Roll Dice' : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
