import { useEffect, useRef, useState } from 'react';
import { Coins } from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type { BetRecord, ClientUser, CoinFlipSide, RainConfig, WalletType } from '../../../types';
import { formatCryptoAmount } from '../../CryptoIcon';
import { BetControls } from '../BetControls';

const MAX_COINS = 5;
const FLIP_MS = 900;

interface CoinFlipGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

interface CoinFlipRound {
  id: number;
  pick: CoinFlipSide;
  flips: CoinFlipSide[];
  won: boolean;
  payout: number;
  multiplier: number;
}

function CoinFace({ side, small = false }: { side: CoinFlipSide; small?: boolean }) {
  const heads = side === 'heads';
  const uid = `${side}-${small ? 's' : 'l'}`;
  return (
    <svg
      viewBox="0 0 120 120"
      className={small ? 'w-full h-full' : 'w-full h-full drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)]'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`cf-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FCE070" />
          <stop offset="50%" stopColor="#E5A910" />
          <stop offset="100%" stopColor="#8E5F04" />
        </linearGradient>
        <linearGradient id={`cf-in-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={heads ? '#E0342F' : '#EE651E'} />
          <stop offset="100%" stopColor={heads ? '#831512' : '#8C3207'} />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="57" fill={`url(#cf-rim-${uid})`} />
      <circle cx="60" cy="60" r="51" fill="#17191F" />
      <circle cx="60" cy="60" r="46" fill={`url(#cf-in-${uid})`} />
      <circle cx="60" cy="60" r="46" fill="none" stroke="#F8D44C" strokeOpacity="0.45" strokeWidth="1.5" />
      {heads ? (
        <path d="M78 36H48L36 46V74L48 84H78V58H58V67H68V74H52L46 69V51L52 46H78V36Z" fill="#F8D44C" />
      ) : (
        <g>
          <path
            d="M42 30H78V37L64 58L78 83V90H42V83L56 58L42 37V30ZM51 39L60 53L69 39H51ZM60 64L51 81H69L60 64Z"
            fill="#F8D44C"
          />
          <circle cx="60" cy="67" r="2.6" fill="#F8D44C" />
        </g>
      )}
    </svg>
  );
}

export function CoinFlipGame({
  user,
  rates,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: CoinFlipGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = onWalletTypeChange ?? setInternalWalletType;

  const [betAmount, setBetAmount] = useState('10.0000');
  const [pick, setPick] = useState<CoinFlipSide>('heads');
  const [coinCount, setCoinCount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState('');
  const [rotation, setRotation] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [lastRound, setLastRound] = useState<CoinFlipRound | null>(null);
  const [history, setHistory] = useState<CoinFlipRound[]>([]);
  const seqRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const edgePct = Math.min(25, Math.max(0.1, Number(houseEdge) || 1));
  const multiplier = Math.round((1 - edgePct / 100) * Math.pow(2, coinCount) * 100) / 100;
  const winChance = Math.pow(0.5, coinCount) * 100;
  const numericBet = Number(betAmount) || 0;
  const projectedPayout = numericBet * multiplier;
  const settled = !spinning && lastRound !== null;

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
        pick: CoinFlipSide;
        flips: CoinFlipSide[];
        won: boolean;
        multiplier: number;
        payout: number;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/coin-flip/play', {
        method: 'POST',
        body: JSON.stringify({
          currency: 'USDT',
          walletType,
          betAmount: numericBet,
          pick,
          coinCount,
        }),
      });

      const round: CoinFlipRound = {
        id: ++seqRef.current,
        pick: res.pick,
        flips: res.flips,
        won: res.won,
        payout: res.payout,
        multiplier: res.multiplier,
      };
      onUserUpdate(res.user);
      onBetCompleted(res.bet);

      // The server has already settled; the animation only reveals the result.
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const finalSide = res.flips[res.flips.length - 1];
      const targetMod = finalSide === 'heads' ? 0 : 180;
      setRevealed(0);
      setLastRound(null);
      setSpinning(true);
      setRotation((prev) => Math.ceil(prev / 360) * 360 + (reduced ? 0 : 1440) + targetMod);

      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(
        () => {
          setSpinning(false);
          setRevealed(res.flips.length);
          setLastRound(round);
          setHistory((prev) => [round, ...prev].slice(0, 12));
          if (res.won) soundFX.win();
          else soundFX.bust();
        },
        reduced ? 0 : FLIP_MS
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coin Flip round failed.');
    } finally {
      setLoading(false);
    }
  };

  const busy = loading || spinning;

  return (
    <div className="flex flex-col gap-3.5">
      <div
        className={`rounded-2xl border border-slate-200 dark:border-amber-500/[0.14] p-4 sm:p-6 flex flex-col justify-between gap-5 min-h-[300px] relative overflow-hidden bg-white dark:bg-[#18171A] ${
          settled && lastRound && !lastRound.won ? 'animate-board-shake' : ''
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 left-1/3 w-64 h-64 rounded-full bg-amber-500/15 blur-3xl animate-ambient-float"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-stone-950 flex items-center justify-center shadow-md shadow-amber-500/25">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">Coin Flip</span>
              <span className="ml-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {(100 - edgePct).toFixed(1)}% RTP · 1–{MAX_COINS} coins
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {history.length === 0 ? (
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Recent flips will appear here
              </span>
            ) : (
              history.map((item) => (
                <span
                  key={item.id}
                  title={`Called ${item.pick}, landed ${item.flips.join(' / ')}`}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold border ${
                    item.won
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.flips.map((f) => (f === 'heads' ? 'H' : 'T')).join('')}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center py-2">
          {settled && lastRound?.won && (
            <div
              key={`cf-wave-${lastRound.id}`}
              aria-hidden="true"
              className="pointer-events-none absolute w-36 h-36 rounded-full border-2 border-amber-400/50 animate-gd-shockwave"
            />
          )}
          <div className="coin-scene relative flex flex-col items-center">
            <div
              key={`cf-arc-${seqRef.current}`}
              style={{ ['--flip-duration' as string]: `${FLIP_MS}ms` }}
              className={spinning ? 'animate-gd-coin-arc' : ''}
            >
              <div
                className="coin-body relative w-28 h-28 sm:w-32 sm:h-32"
                style={{
                  transform: `rotateY(${rotation}deg)`,
                  transition: `transform ${FLIP_MS}ms cubic-bezier(0.2, 0.82, 0.25, 1)`,
                }}
              >
                <div className="coin-face absolute inset-0">
                  <CoinFace side="heads" />
                </div>
                <div className="coin-face coin-face-back absolute inset-0">
                  <CoinFace side="tails" />
                </div>
              </div>
            </div>
            <div
              aria-hidden="true"
              style={{ ['--flip-duration' as string]: `${FLIP_MS}ms` }}
              className={`mt-4 w-24 h-3 rounded-full bg-black/60 blur-[4px] ${spinning ? 'animate-gd-coin-shadow' : ''}`}
            />
          </div>

          {coinCount > 1 && (
            <div className="mt-3 flex items-center gap-2">
              {Array.from({ length: coinCount }).map((_, idx) => {
                const side = lastRound && idx < revealed ? lastRound.flips[idx] : null;
                const matched = side === pick;
                return (
                  <div
                    key={idx}
                    className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all ${
                      side === null
                        ? 'border-slate-300 dark:border-amber-500/[0.2] bg-slate-50 dark:bg-[#111113]'
                        : matched
                          ? 'border-amber-400 bg-amber-400/15 scale-105'
                          : 'border-rose-500 bg-rose-500/15'
                    }`}
                    title={side ? (side === 'heads' ? 'Heads' : 'Tails') : `Coin ${idx + 1}`}
                  >
                    {side ? (
                      <div className="w-6 h-6">
                        <CoinFace side={side} small />
                      </div>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500">{idx + 1}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 min-h-[28px] flex items-center justify-center">
            {spinning ? (
              <span className="text-xs font-mono text-amber-600 dark:text-amber-400">Coin in the air…</span>
            ) : settled && lastRound ? (
              <div
                className={`px-3.5 py-1 rounded-xl border text-xs font-mono tabular-nums font-semibold animate-game-pop ${
                  lastRound.won
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-200'
                }`}
              >
                {lastRound.won
                  ? `Won ${formatCryptoAmount(lastRound.payout, 'USDT')} USDT · ${lastRound.multiplier.toFixed(2)}x`
                  : `Missed · landed ${lastRound.flips.join(' / ')}`}
              </div>
            ) : (
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Call Heads or Tails — every coin must match to win
              </span>
            )}
          </div>
        </div>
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
            <div className="grid grid-cols-2 gap-2">
              {(['heads', 'tails'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  disabled={busy}
                  onClick={() => setPick(side)}
                  className={`py-2 rounded-lg border text-xs font-bold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                    pick === side
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {side}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: MAX_COINS }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={busy}
                  onClick={() => setCoinCount(n)}
                  aria-label={`${n} ${n === 1 ? 'coin' : 'coins'}`}
                  className={`py-1 text-[11px] font-mono font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                    coinCount === n
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-stone-950 border-amber-400/60'
                      : 'bg-slate-50 dark:bg-[#111113] border-slate-300 dark:border-amber-500/[0.14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {n}×
                </button>
              ))}
            </div>
            <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-amber-500/[0.14] rounded-lg px-2.5 py-1.5 text-[10px] text-slate-600 dark:text-slate-400 space-y-0.5">
              <div className="flex justify-between">
                <span>Chance</span>
                <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                  {winChance.toFixed(winChance < 10 ? 2 : 1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Multiplier</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {multiplier.toFixed(2)}x
                </span>
              </div>
              <div className="flex justify-between">
                <span>Payout</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatCryptoAmount(projectedPayout, 'USDT')}
                </span>
              </div>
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
              {busy ? 'Flipping...' : user ? 'Flip Coin' : 'Sign In to Play'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
