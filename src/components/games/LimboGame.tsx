import { useState } from 'react';
import { apiRequest } from '../../lib/api';
import { soundFX } from '../../lib/sound';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { BetControls } from './BetControls';
import { LimboBoard } from './gdOriginals/LimboBoard';
import type { BoardRecentBet } from './gdOriginals/types';

interface LimboGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

interface LimboRound {
  crashMultiplier: number;
  won: boolean;
  profit: number;
}

export function LimboGame({
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: LimboGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;
  const [betAmount, setBetAmount] = useState('10.0000');
  const [targetInput, setTargetInput] = useState('2.00');
  const [loading, setLoading] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [roundId, setRoundId] = useState(0);
  const [error, setError] = useState('');
  const [lastRound, setLastRound] = useState<LimboRound | null>(null);
  const [recent, setRecent] = useState<BoardRecentBet[]>([]);
  // The server settles instantly; the board only animates the reveal, so the
  // streak strip and sounds are applied once that animation completes.
  const [pending, setPending] = useState<{ won: boolean; bet: BoardRecentBet } | null>(null);

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 1));
  const rtpPct = Math.round((100 - edgePct) * 100) / 100;
  const parsedTarget = Number(targetInput);
  const validTarget = Number.isFinite(parsedTarget)
    ? Math.min(1_000_000, Math.max(1.01, Math.round(parsedTarget * 100) / 100))
    : 2.0;
  const winChance = Math.min(98.99, Math.max(0.0001, Math.round((rtpPct / validTarget) * 10000) / 10000));
  const numericBet = Number(betAmount) || 0;
  const projectedPayout = numericBet * validTarget;

  const handlePlay = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLoading(true);
    try {
      soundFX.click();
      const res = await apiRequest<{
        crashMultiplier: number;
        targetMultiplier: number;
        won: boolean;
        payout: number;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/limbo/play', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: numericBet,
          targetMultiplier: validTarget,
        }),
      });
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      setPending({
        won: res.won,
        bet: { id: res.bet.id, won: res.won, outcomeDisplay: `${res.crashMultiplier.toFixed(2)}×` },
      });
      setLastRound({
        crashMultiplier: res.crashMultiplier,
        won: res.won,
        profit: res.payout - numericBet,
      });
      setAnimating(true);
      setRoundId((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Limbo round failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnimationComplete = () => {
    setAnimating(false);
    if (!pending) return;
    setRecent((prev) => [pending.bet, ...prev].slice(0, 12));
    if (pending.won) soundFX.win();
    else soundFX.bust();
    setPending(null);
  };

  const busy = loading || animating;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="rounded-2xl border border-stone-800 overflow-hidden">
        <LimboBoard
          targetMultiplier={validTarget}
          resultMultiplier={lastRound ? lastRound.crashMultiplier : null}
          lastWon={lastRound ? lastRound.won : null}
          lastProfit={lastRound ? lastRound.profit : null}
          isAnimating={animating}
          roundId={roundId}
          instantMode={false}
          recentBets={recent}
          houseEdgePercent={edgePct}
          currencySymbol="$"
          onAnimationComplete={handleAnimationComplete}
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
            disabled={busy}
            layout="horizontal"
          />

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  <span>Target Multiplier</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">x</span>
                </div>
                <input
                  type="number"
                  min={1.01}
                  max={1000000}
                  step={0.01}
                  disabled={busy}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-amber-500/[0.16] rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-amber-500/[0.14] rounded-lg px-2.5 py-1.5 flex flex-col justify-center">
                <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-400">
                  <span>Chance</span>
                  <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                    {winChance.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                  <span>Payout</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCryptoAmount(projectedPayout, 'USDT')}
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1.25, 2, 5, 10, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={busy}
                  onClick={() => setTargetInput(preset.toFixed(2))}
                  className={`py-1 text-[11px] font-mono font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    Math.abs(validTarget - preset) < 0.005
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {preset}x
                </button>
              ))}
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
              disabled={busy}
              onClick={handlePlay}
              data-auto-bet-play="true"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 font-bold text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {busy ? 'Launching...' : user ? 'Play Limbo' : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
