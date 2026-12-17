import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../../types';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';
import {
  clampGuessMultiplier,
  getExactHitMultiplier,
  getTargetZoneBounds,
} from './targetDropMath';
import type { TargetDropRound } from './types';
import { TargetDropVisualStage } from './TargetDropVisualStage';

interface TargetDropGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

const GUESS_PRESETS = [1.5, 2, 5, 10, 25, 50, 100];

export function TargetDropGame({
  user,
  rates,
  houseEdge = 2,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: TargetDropGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [guessInput, setGuessInput] = useState('5.00');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'idle' | 'sweeping' | 'settled'>('idle');
  const [displayRoll, setDisplayRoll] = useState(1.0);
  const [activeRound, setActiveRound] = useState<TargetDropRound | null>(null);
  const [history, setHistory] = useState<TargetDropRound[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    []
  );

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 2));
  const rtp = (100 - edgePct) / 100;
  const guess = useMemo(() => clampGuessMultiplier(parseFloat(guessInput) || 2), [guessInput]);
  const zone = useMemo(() => getTargetZoneBounds(guess), [guess]);
  const exactHitMult = useMemo(() => getExactHitMultiplier(guess, rtp), [guess, rtp]);
  const numericBet = Number(betAmount) || 0;

  const sweepTo = useCallback(
    (target: number, durationMs: number): Promise<void> =>
      new Promise((resolve) => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
          setDisplayRoll(target);
          resolve();
          return;
        }
        const start = performance.now();
        const endLog = Math.log10(Math.min(1000, Math.max(1, target)));
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / durationMs);
          const eased = 1 - Math.pow(1 - t, 3);
          setDisplayRoll(t >= 1 ? target : Math.pow(10, endLog * eased));
          if (t < 1) {
            rafRef.current = requestAnimationFrame(tick);
          } else {
            rafRef.current = null;
            resolve();
          }
        };
        rafRef.current = requestAnimationFrame(tick);
      }),
    []
  );

  const handlePlay = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setLoading(true);
    setPhase('sweeping');
    setActiveRound(null);
    setDisplayRoll(1.0);
    try {
      soundFX.click();
      const res = await apiRequest<{
        round: TargetDropRound;
        won: boolean;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/target-drop/play', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: numericBet,
          guessMultiplier: guess,
        }),
      });
      // The server has already settled the bet; update balances immediately and
      // let the stage animate the reveal.
      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      await sweepTo(res.round.rolledMultiplier, 520);
      setActiveRound(res.round);
      setPhase('settled');
      setHistory((prev) => [res.round, ...prev].slice(0, 12));
      if (res.round.isHit) soundFX.win();
      else soundFX.bust();
    } catch (err) {
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Target Drop round failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <TargetDropVisualStage
        phase={phase}
        displayRoll={displayRoll}
        guessMultiplier={guess}
        exactHitMult={exactHitMult}
        zoneMin={zone.zoneMin}
        zoneMax={zone.zoneMax}
        activeRound={activeRound}
        rtp={rtp}
      />

      {history.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {history.map((r) => (
            <span
              key={r.id}
              title={`Guess ${r.guessMultiplier.toFixed(2)}x`}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-mono tabular-nums font-semibold border ${
                r.isHit
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400'
              }`}
            >
              {r.rolledMultiplier.toFixed(2)}x
            </span>
          ))}
        </div>
      )}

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
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  <span>Guess Multiplier</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">x</span>
                </div>
                <input
                  type="number"
                  min={1.1}
                  max={100}
                  step={0.01}
                  disabled={loading}
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-amber-500/[0.16] rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-amber-500/[0.14] rounded-lg px-2.5 py-1.5 flex flex-col justify-center text-[10px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>Zone chance</span>
                  <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                    {zone.winChancePct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between mt-0.5">
                  <span>Max payout</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCryptoAmount(numericBet * exactHitMult, 'USDT')}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GUESS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={loading}
                  onClick={() => setGuessInput(preset.toFixed(2))}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    Math.abs(guess - preset) < 0.005
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Zone {zone.zoneMin.toFixed(2)}x – {zone.zoneMax.toFixed(2)}x · {(100 - edgePct).toFixed(1)}% RTP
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
              onClick={handlePlay}
              data-auto-bet-play="true"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 font-bold text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {loading ? 'Dropping...' : user ? 'Drop' : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
