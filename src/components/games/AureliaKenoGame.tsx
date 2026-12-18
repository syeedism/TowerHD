import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, Grid3X3, Shuffle, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { soundFX } from '../../lib/sound';
import {
  AURELIA_BOARD_SIZES,
  AURELIA_BOARD_SPECS,
  AURELIA_RISKS,
  getAureliaPayoutTable,
  type AureliaBoardSize,
  type AureliaRisk,
} from '../../lib/aureliaKeno';
import type { BetRecord, ClientUser, RainConfig, WalletType } from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { BetControls } from './BetControls';

interface AureliaKenoGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

interface RoundResult {
  boardSize: AureliaBoardSize;
  picks: number[];
  drawn: number[];
  hits: number[];
  multiplier: number;
  payout: number;
  won: boolean;
}

const RISK_LABELS: Record<AureliaRisk, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  extreme: 'Extreme',
};

function formatMult(m: number): string {
  if (m >= 1000) return `${Math.round(m).toLocaleString('en-US')}x`;
  if (m >= 100) return `${m.toFixed(0)}x`;
  if (m >= 10) return `${m.toFixed(1)}x`;
  return `${m.toFixed(2)}x`;
}

export function AureliaKenoGame({
  user,
  rates,
  houseEdge = 1.5,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: AureliaKenoGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [boardSize, setBoardSize] = useState<AureliaBoardSize>(40);
  const [risk, setRisk] = useState<AureliaRisk>('medium');
  const [picks, setPicks] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revealedCount, setRevealedCount] = useState(0);
  const [lastResult, setLastResult] = useState<RoundResult | null>(null);

  const revealTimerRef = useRef<number | null>(null);
  const spec = AURELIA_BOARD_SPECS[boardSize];

  useEffect(() => {
    return () => {
      if (revealTimerRef.current !== null) window.clearInterval(revealTimerRef.current);
    };
  }, []);

  const resetRound = () => {
    setError('');
    setLastResult(null);
    setRevealedCount(0);
  };

  const changeBoardSize = (size: AureliaBoardSize) => {
    if (loading || size === boardSize) return;
    soundFX.click();
    resetRound();
    setBoardSize(size);
    setPicks([]);
  };

  const togglePick = (num: number) => {
    if (loading) return;
    resetRound();
    soundFX.click();
    setPicks((prev) => {
      if (prev.includes(num)) return prev.filter((n) => n !== num);
      if (prev.length >= spec.maxPicks) {
        setError(`Maximum ${spec.maxPicks} numbers on a ${boardSize}-number board.`);
        return prev;
      }
      return [...prev, num].sort((a, b) => a - b);
    });
  };

  const handleAutoPick = () => {
    if (loading) return;
    resetRound();
    soundFX.click();
    const count = Math.min(spec.maxPicks, Math.max(1, picks.length > 0 ? picks.length : 5));
    const pool = Array.from({ length: boardSize }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setPicks(pool.slice(0, count).sort((a, b) => a - b));
  };

  const handleClear = () => {
    if (loading) return;
    resetRound();
    setPicks([]);
  };

  const handlePlay = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (picks.length < 1) {
      setError(`Select at least 1 number (up to ${spec.maxPicks}).`);
      return;
    }
    if (revealTimerRef.current !== null) {
      window.clearInterval(revealTimerRef.current);
      revealTimerRef.current = null;
    }

    setError('');
    setLoading(true);
    setRevealedCount(0);
    setLastResult(null);

    try {
      soundFX.click();
      const res = await apiRequest<{
        boardSize: AureliaBoardSize;
        risk: AureliaRisk;
        picks: number[];
        drawn: number[];
        hits: number[];
        multiplier: number;
        payout: number;
        won: boolean;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/aurelia-keno/play', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: Number(betAmount),
          boardSize,
          picks,
          risk,
        }),
      });

      onUserUpdate(res.user);
      onBetCompleted(res.bet);
      setLastResult({
        boardSize: res.boardSize,
        picks: res.picks,
        drawn: res.drawn,
        hits: res.hits,
        multiplier: res.multiplier,
        payout: res.payout,
        won: res.won,
      });

      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reducedMotion) {
        setRevealedCount(res.drawn.length);
        setLoading(false);
        if (res.won) soundFX.win();
        else soundFX.bust();
        return;
      }

      let step = 0;
      const interval = res.drawn.length > 12 ? 35 : 55;
      revealTimerRef.current = window.setInterval(() => {
        step += 1;
        setRevealedCount(step);
        if (res.picks.includes(res.drawn[step - 1])) soundFX.safeTile(step);
        if (step >= res.drawn.length) {
          if (revealTimerRef.current !== null) {
            window.clearInterval(revealTimerRef.current);
            revealTimerRef.current = null;
          }
          setLoading(false);
          if (res.won) soundFX.win();
          else soundFX.bust();
        }
      }, interval);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aurelia Keno round failed.');
      setLoading(false);
    }
  };

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 1.5));
  const activeTable = useMemo(
    () => (picks.length > 0 ? getAureliaPayoutTable(boardSize, risk, picks.length, edgePct) : []),
    [boardSize, risk, picks.length, edgePct]
  );

  const showingResult = lastResult && lastResult.boardSize === boardSize ? lastResult : null;
  const visibleDrawn = showingResult ? showingResult.drawn.slice(0, revealedCount) : [];
  const revealComplete = Boolean(showingResult && revealedCount >= showingResult.drawn.length);
  const currentVisibleHits = showingResult
    ? visibleDrawn.filter((n) => showingResult.picks.includes(n)).length
    : 0;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="rounded-2xl border border-slate-200 dark:border-amber-500/[0.14] p-3.5 sm:p-5 flex flex-col gap-3.5 relative overflow-hidden bg-white dark:bg-[#18171A]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-1/4 w-60 h-60 rounded-full bg-amber-500/15 blur-3xl animate-ambient-float"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-1/4 w-52 h-52 rounded-full bg-yellow-500/10 blur-3xl animate-ambient-float"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-yellow-600 text-slate-950 flex items-center justify-center shadow-md shadow-amber-500/25">
              <Grid3X3 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                Aurelia Keno
              </span>
              <span className="ml-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {boardSize} Numbers · Draw {spec.drawCount} · Pick 1–{spec.maxPicks} ·{' '}
                {(100 - edgePct).toFixed(1)}% RTP
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
            <span className="text-slate-700 dark:text-slate-300">
              Selected: <strong>{picks.length}/{spec.maxPicks}</strong>
            </span>
            {showingResult && (
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                Hits: {currentVisibleHits}/{showingResult.picks.length}
              </span>
            )}
          </div>
        </div>

        <div
          className="relative z-10 flex flex-wrap items-center justify-center gap-1.5"
          role="group"
          aria-label="Board size"
        >
          {AURELIA_BOARD_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              disabled={loading}
              onClick={() => changeBoardSize(size)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                boardSize === size
                  ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 border-amber-400'
                  : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.16] text-slate-700 dark:text-slate-300 hover:border-amber-500'
              }`}
            >
              {size}
            </button>
          ))}
        </div>

        <div
          className="relative z-10 grid gap-1.5 sm:gap-2 max-w-2xl w-full mx-auto"
          style={{ gridTemplateColumns: `repeat(${spec.cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: boardSize }, (_, idx) => {
            const num = idx + 1;
            const isPicked = picks.includes(num);
            const isDrawn = visibleDrawn.includes(num);
            const isHit = isPicked && isDrawn;

            let tileCls =
              'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.16] text-slate-800 dark:text-slate-200 hover:border-amber-500 dark:hover:border-amber-400';
            if (isHit) {
              tileCls =
                'bg-gradient-to-br from-emerald-400/30 to-teal-400/20 border-emerald-400 text-emerald-900 dark:text-emerald-200 shadow-[0_0_18px_-4px_rgba(16,185,129,0.65)] scale-[1.03] animate-tile-flip';
            } else if (isDrawn) {
              tileCls =
                'bg-rose-500/15 border-rose-500/55 text-rose-700 dark:text-rose-300 animate-tile-flip';
            } else if (isPicked) {
              tileCls =
                'bg-gradient-to-br from-amber-400 to-yellow-600 text-slate-950 border-amber-300 shadow-sm';
            }

            return (
              <button
                key={num}
                type="button"
                disabled={loading}
                onClick={() => togglePick(num)}
                className={`relative h-9 sm:h-11 rounded-xl border-2 font-mono tabular-nums text-xs sm:text-sm font-bold flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer disabled:cursor-default ${tileCls}`}
                aria-label={`Number ${num}${isHit ? ' hit' : isPicked ? ' selected' : ''}`}
              >
                <span>{num}</span>
                {isHit && (
                  <Sparkles
                    className="w-3 h-3 text-emerald-500 dark:text-emerald-300 absolute top-1 right-1 animate-game-pop"
                    aria-hidden="true"
                  />
                )}
                {!isHit && isPicked && (
                  <Check className="w-2.5 h-2.5 text-slate-950/80 absolute top-1 right-1" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <div className="relative z-10 max-w-2xl w-full mx-auto space-y-2">
          {picks.length > 0 ? (
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-11 gap-1">
              {activeTable.map((mult, hitIdx) => {
                const isMatchedTier = revealComplete && showingResult?.hits.length === hitIdx;
                return (
                  <div
                    key={hitIdx}
                    className={`rounded-lg border px-1.5 py-1 text-center font-mono tabular-nums transition-all ${
                      isMatchedTier
                        ? mult > 0
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-700 dark:text-emerald-200 font-bold animate-game-pop'
                          : 'bg-rose-500/15 border-rose-500/60 text-rose-700 dark:text-rose-200 font-bold'
                        : 'bg-slate-50 dark:bg-[#111113] border-slate-200 dark:border-amber-500/[0.14] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-[10px] font-bold">{formatMult(mult)}</div>
                    <div className="text-[9px] text-slate-500 dark:text-slate-400">
                      {hitIdx} {hitIdx === 1 ? 'hit' : 'hits'}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center text-xs text-slate-600 dark:text-slate-400">
              Pick 1–{spec.maxPicks} numbers or use Auto Pick to see the payout table
            </div>
          )}

          <div className="min-h-[30px] flex items-center justify-center relative">
            {revealComplete && showingResult ? (
              <div
                className={`px-3.5 py-1 rounded-xl border text-xs font-mono tabular-nums font-semibold animate-game-pop ${
                  showingResult.won
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-200'
                }`}
              >
                {showingResult.won
                  ? `Matched ${showingResult.hits.length}/${showingResult.picks.length} · Won ${formatCryptoAmount(showingResult.payout, 'USDT')} USDT (${showingResult.multiplier.toFixed(2)}x)`
                  : `Matched ${showingResult.hits.length}/${showingResult.picks.length} · 0.00x`}
              </div>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Rose tiles = house draw · Emerald tiles = matched hits
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#18171A] border border-slate-200 dark:border-amber-500/[0.14] rounded-2xl p-3.5 sm:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_220px] gap-3.5 items-end">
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
            <div>
              <span className="block text-[11px] text-slate-700 dark:text-slate-300 mb-1">Risk Level</span>
              <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-[#111113] p-1 rounded-xl border border-slate-200 dark:border-amber-500/[0.14]">
                {AURELIA_RISKS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    disabled={loading}
                    onClick={() => setRisk(level)}
                    className={`py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                      risk === level
                        ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    } disabled:opacity-50`}
                  >
                    {RISK_LABELS[level]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleAutoPick}
                className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#111113] dark:hover:bg-white/[0.06] border border-slate-300 dark:border-amber-500/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Auto Pick</span>
              </button>
              <button
                type="button"
                disabled={loading || picks.length === 0}
                onClick={handleClear}
                className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#111113] dark:hover:bg-white/[0.06] border border-slate-300 dark:border-amber-500/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Clear Table</span>
              </button>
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
              disabled={loading || picks.length === 0}
              onClick={handlePlay}
              data-auto-bet-play="true"
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-bold text-xs sm:text-sm transition-all shadow-lg shadow-amber-500/20 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              {loading
                ? 'Drawing...'
                : user
                  ? `Play Aurelia Keno (${picks.length}/${spec.maxPicks})`
                  : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
