import { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  ChevronDown,
  Clock,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { formatCryptoAmount } from '../CryptoIcon';
import type { GameSessionStats } from './gameSession';

type BetStrategy =
  | 'fixed'
  | 'increase_on_loss'
  | 'decrease_on_loss'
  | 'increase_on_win'
  | 'decrease_on_win';

interface AutoBetPanelProps {
  gameLabel: string;
  balance: number;
  userSignedIn: boolean;
  onRequireAuth: () => void;
  unsupported?: boolean;
  unsupportedReason?: string;
  sessionStats: GameSessionStats;
  onResetSessionStats: () => void;
  completedRounds: number;
  onOpenProvablyFair?: () => void;
}

interface AutoBetSettings {
  baseBet: number;
  numberOfBets: number;
  delayMs: number;
  strategy: BetStrategy;
  multiplier: number;
  stopProfit: number;
  stopLoss: number;
}

const STORAGE_KEY = 'copyfreshhd:auto-bet-settings';
const DEFAULT_SETTINGS: AutoBetSettings = {
  baseBet: 1,
  numberOfBets: 100,
  delayMs: 1200,
  strategy: 'fixed',
  multiplier: 2,
  stopProfit: 0,
  stopLoss: 0,
};

const VALID_STRATEGIES: BetStrategy[] = [
  'fixed',
  'increase_on_loss',
  'decrease_on_loss',
  'increase_on_win',
  'decrease_on_win',
];

function loadSettings(): AutoBetSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    const savedNumberOfBets = Number(parsed.numberOfBets);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      baseBet: Math.max(0.0001, Number(parsed.baseBet) || DEFAULT_SETTINGS.baseBet),
      numberOfBets:
        Number.isFinite(savedNumberOfBets) && savedNumberOfBets >= 0
          ? Math.floor(savedNumberOfBets)
          : DEFAULT_SETTINGS.numberOfBets,
      delayMs: Math.max(200, Number(parsed.delayMs) || DEFAULT_SETTINGS.delayMs),
      strategy: VALID_STRATEGIES.includes(parsed.strategy)
        ? (parsed.strategy as BetStrategy)
        : DEFAULT_SETTINGS.strategy,
      multiplier: Math.max(0.01, Number(parsed.multiplier) || DEFAULT_SETTINGS.multiplier),
      stopProfit: Math.max(0, Number(parsed.stopProfit) || 0),
      stopLoss: Math.max(0, Number(parsed.stopLoss) || 0),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  const abs = Math.abs(value);
  return value.toLocaleString('en-US', {
    minimumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
    maximumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
  });
}

function formatSignedUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe >= 0 ? '+' : '-'}$${formatAmount(Math.abs(safe))}`;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const FIELD_INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs font-mono tabular-nums text-stone-900 outline-none transition-colors focus:border-violet-400 dark:border-amber-500/[0.14] dark:bg-[#111113] dark:text-white';

const FIELD_LABEL_CLASS =
  'block text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400';

export function AutoBetPanel({
  gameLabel,
  balance,
  userSignedIn,
  onRequireAuth,
  unsupported = false,
  unsupportedReason,
  sessionStats,
  onResetSessionStats,
  completedRounds,
  onOpenProvablyFair,
}: AutoBetPanelProps) {
  const [settings, setSettings] = useState<AutoBetSettings>(loadSettings);
  const [open, setOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [betsPlaced, setBetsPlaced] = useState(0);
  const [currentBet, setCurrentBet] = useState(settings.baseBet);
  const [stopReason, setStopReason] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const panelId = useId();
  const runningRef = useRef(false);
  const pausedRef = useRef(false);
  const balanceRef = useRef(balance);
  const statsRef = useRef(sessionStats);
  const completedRoundsRef = useRef(completedRounds);
  const settingsRef = useRef(settings);

  balanceRef.current = balance;
  statsRef.current = sessionStats;
  completedRoundsRef.current = completedRounds;
  settingsRef.current = settings;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors (private mode / strict browser policy).
    }
  }, [settings]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(
    () => () => {
      runningRef.current = false;
      pausedRef.current = false;
    },
    []
  );

  useEffect(() => {
    runningRef.current = false;
    pausedRef.current = false;
    setRunning(false);
    setPaused(false);
    setBetsPlaced(0);
    setStopReason('');
  }, [gameLabel]);

  const setInputValue = (input: HTMLInputElement | null, value: number) => {
    if (!input) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value.toFixed(4).replace(/\.?0+$/, '') || '0');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const stop = (reason?: string) => {
    runningRef.current = false;
    pausedRef.current = false;
    setRunning(false);
    setPaused(false);
    if (reason) setStopReason(reason);
  };

  const togglePause = () => {
    if (!runningRef.current) return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const resetPanelAndStats = () => {
    setBetsPlaced(0);
    setStopReason('');
    onResetSessionStats();
  };

  const start = async () => {
    if (!userSignedIn) {
      onRequireAuth();
      return;
    }
    if (unsupported || runningRef.current) return;

    runningRef.current = true;
    pausedRef.current = false;
    setRunning(true);
    setPaused(false);
    setStopReason('');
    setBetsPlaced(0);

    let wager = Math.max(0.0001, Number(settingsRef.current.baseBet) || 0.0001);
    let placed = 0;
    const startProfit = statsRef.current.profit;
    setCurrentBet(wager);

    while (runningRef.current) {
      if (pausedRef.current) {
        await sleep(160);
        continue;
      }

      const currentSettings = settingsRef.current;

      if (placed >= currentSettings.numberOfBets && currentSettings.numberOfBets > 0) {
        stop(`Target reached — ${placed} bets completed`);
        break;
      }

      const runProfit = statsRef.current.profit - startProfit;
      if (currentSettings.stopProfit > 0 && runProfit >= currentSettings.stopProfit) {
        stop(`Take profit reached (${formatSignedUsd(runProfit)})`);
        break;
      }
      if (currentSettings.stopLoss > 0 && runProfit <= -currentSettings.stopLoss) {
        stop(`Stop loss reached (${formatSignedUsd(runProfit)})`);
        break;
      }
      if (balanceRef.current < wager) {
        stop('Insufficient balance for the next bet');
        break;
      }

      const playButton = document.querySelector<HTMLButtonElement>(
        '[data-auto-bet-play="true"]'
      );
      const betInput = document.querySelector<HTMLInputElement>(
        '[data-auto-bet-amount="true"]'
      );
      if (!playButton || !betInput) {
        await sleep(250);
        continue;
      }
      if (playButton.disabled) {
        await sleep(220);
        continue;
      }

      setInputValue(betInput, wager);
      await sleep(110);
      if (!runningRef.current) break;

      const beforeRounds = completedRoundsRef.current;
      const beforeBalance = balanceRef.current;
      const beforeProfit = statsRef.current.profit;
      const roundStartedAt = Date.now();
      playButton.click();
      placed += 1;
      setBetsPlaced(placed);

      let outcomeSeen = false;
      while (runningRef.current && Date.now() - roundStartedAt < 20_000) {
        if (completedRoundsRef.current > beforeRounds) {
          outcomeSeen = true;
          break;
        }
        const button = document.querySelector<HTMLButtonElement>(
          '[data-auto-bet-play="true"]'
        );
        const balanceChanged = Math.abs(balanceRef.current - beforeBalance) > 0.0000001;
        if (Date.now() - roundStartedAt > 1200 && balanceChanged && button && !button.disabled) {
          outcomeSeen = true;
          break;
        }
        await sleep(140);
      }

      if (!runningRef.current) break;
      if (!outcomeSeen) {
        stop('Round timed out — auto bet stopped');
        break;
      }

      const roundProfit = statsRef.current.profit - beforeProfit;
      const latestOutcome = statsRef.current.recentResults[0];
      const won =
        roundProfit > 0.0000001 ||
        (Math.abs(roundProfit) <= 0.0000001 && outcomeSeen && latestOutcome === true);
      const lost =
        roundProfit < -0.0000001 ||
        (!won && outcomeSeen && latestOutcome === false);

      const factor = Math.max(0.01, Number(settingsRef.current.multiplier) || 1);
      if (currentSettings.strategy === 'increase_on_loss' && lost) wager *= factor;
      if (currentSettings.strategy === 'decrease_on_loss' && lost) wager /= factor;
      if (currentSettings.strategy === 'increase_on_win' && won) wager *= factor;
      if (currentSettings.strategy === 'decrease_on_win' && won) wager /= factor;

      wager = Math.max(0.0001, wager);
      setCurrentBet(wager);
      setInputValue(
        document.querySelector<HTMLInputElement>('[data-auto-bet-amount="true"]'),
        wager
      );

      const delay = Math.max(200, Number(currentSettings.delayMs) || 1200);
      const delayEnd = Date.now() + delay;
      while (runningRef.current && Date.now() < delayEnd) {
        await sleep(100);
      }
    }

    setRunning(false);
    setPaused(false);
  };

  const update = <K extends keyof AutoBetSettings>(key: K, value: AutoBetSettings[K]) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
  };

  const rounds = sessionStats.rounds;
  const winRate = rounds > 0 ? (sessionStats.wins / rounds) * 100 : 0;
  const netTone =
    sessionStats.profit > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : sessionStats.profit < 0
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-stone-700 dark:text-stone-200';
  const elapsedMs = Math.max(0, now - sessionStats.startedAt);
  const targetBets = settings.numberOfBets > 0 ? settings.numberOfBets : 0;
  const betProgress = targetBets > 0 ? Math.min(100, (betsPlaced / targetBets) * 100) : 0;
  const streakLabel =
    sessionStats.currentStreak > 0
      ? `${sessionStats.currentStreak}W streak`
      : sessionStats.currentStreak < 0
        ? `${Math.abs(sessionStats.currentStreak)}L streak`
        : '—';

  const statusLine = running
    ? paused
      ? `Paused · ${betsPlaced} bets queued`
      : `${betsPlaced} bets placed · next ${formatCryptoAmount(currentBet, 'USDT')} USDT`
    : unsupported
      ? unsupportedReason || 'Manual round engine · live stats active'
      : stopReason || `${gameLabel} · live session statistics`;

  return (
    <section
      className="game-auto-bar overflow-hidden rounded-2xl border border-stone-200/90 bg-white/95 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.45)] backdrop-blur-sm transition-colors dark:border-amber-500/[0.16] dark:bg-[#17161A]/95"
      aria-label="Auto bet and live session statistics"
    >
      <div className="flex items-center gap-2 px-2.5 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="group flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
        >
          <span
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border shadow-xs transition-colors ${
              running
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'border-violet-400/40 bg-violet-500/12 text-violet-600 dark:text-violet-300'
            }`}
          >
            <Bot className="h-4.5 w-4.5" />
            {running && (
              <span className="game-live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-white bg-emerald-400 dark:border-[#17161A]" />
            )}
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold tracking-tight text-stone-900 dark:text-white sm:text-[13px]">
                Auto Bet &amp; Live Session
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                  running
                    ? paused
                      ? 'border-amber-400/45 bg-amber-400/10 text-amber-700 dark:text-amber-300'
                      : 'border-emerald-400/45 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-200 bg-stone-100 text-stone-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-stone-400'
                }`}
              >
                <Activity className="h-2.5 w-2.5" />
                {running ? (paused ? 'Paused' : 'Running') : 'Live'}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[10.5px] font-mono text-stone-500 dark:text-stone-400">
              {statusLine}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenProvablyFair && (
            <button
              type="button"
              onClick={onOpenProvablyFair}
              title="Provably Fair & Seed Verification"
              aria-label="Open provably fair verification"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-emerald-600 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300 sm:hidden cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
            </button>
          )}
          {running ? (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 text-[11px] font-bold text-amber-700 transition-colors hover:bg-amber-400/20 dark:text-amber-300 cursor-pointer"
              >
                {paused ? <Play className="h-3 w-3 fill-current" /> : <Pause className="h-3 w-3" />}
                <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={() => stop('Stopped manually')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 text-[11px] font-bold text-rose-700 transition-colors hover:bg-rose-500/20 dark:text-rose-300 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void start()}
              disabled={unsupported}
              title={
                unsupported
                  ? unsupportedReason || 'Auto bet is unavailable for this multi-step game'
                  : 'Start automated betting'
              }
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-500 px-3 text-[11px] font-bold text-white shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>{userSignedIn ? 'Start' : 'Sign In'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? 'Collapse auto bet and stats panel' : 'Expand auto bet and stats panel'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-stone-300 dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Always-visible live session micro stats */}
      <div className="grid grid-cols-4 gap-1.5 border-t border-stone-200/70 bg-stone-50/70 px-2.5 py-2 dark:border-white/[0.07] dark:bg-[#111113]/60 sm:gap-2 sm:px-3.5">
        <div className="min-w-0 rounded-lg px-1.5 py-0.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Rounds
          </div>
          <div key={rounds} className="animate-game-pop font-mono text-xs font-extrabold tabular-nums text-stone-900 dark:text-white sm:text-sm">
            {rounds}
          </div>
        </div>
        <div className="min-w-0 rounded-lg px-1.5 py-0.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Win rate
          </div>
          <div className="font-mono text-xs font-extrabold tabular-nums text-stone-900 dark:text-white sm:text-sm">
            {winRate.toFixed(1)}%
          </div>
        </div>
        <div className="min-w-0 rounded-lg px-1.5 py-0.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Net P/L
          </div>
          <div
            key={sessionStats.profit}
            className={`animate-game-pop truncate font-mono text-xs font-extrabold tabular-nums sm:text-sm ${netTone}`}
          >
            {formatSignedUsd(sessionStats.profit)}
          </div>
        </div>
        <div className="min-w-0 rounded-lg px-1.5 py-0.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Session
          </div>
          <div className="font-mono text-xs font-extrabold tabular-nums text-stone-900 dark:text-white sm:text-sm">
            {formatDuration(elapsedMs)}
          </div>
        </div>
      </div>

      {open && (
        <div
          id={panelId}
          className="game-engine-panel-enter border-t border-stone-200/70 px-2.5 pb-3 pt-3 dark:border-white/[0.08] sm:px-4"
        >
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
            {/* Auto bet config */}
            <div className="rounded-xl border border-stone-200/80 bg-stone-50/75 p-3 dark:border-white/[0.08] dark:bg-[#111113]/75">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                  <Zap className="h-3.5 w-3.5 text-violet-500 dark:text-violet-300" />
                  <span>Auto Bet Strategy</span>
                </div>
                <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                  Available: {formatCryptoAmount(balance, 'USDT')} USDT
                </span>
              </div>

              {unsupported && (
                <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {unsupportedReason ||
                      'Auto Bet is available on single-round games. This multi-step game still tracks live session stats below.'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className={FIELD_LABEL_CLASS}>
                  Base bet
                  <input
                    type="number"
                    min="0.0001"
                    step="any"
                    value={settings.baseBet}
                    onChange={(e) => update('baseBet', Math.max(0.0001, Number(e.target.value) || 0.0001))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
                <label className={FIELD_LABEL_CLASS}>
                  Number of bets
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={settings.numberOfBets}
                    onChange={(e) => update('numberOfBets', Math.max(0, Number(e.target.value) || 0))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
                <label className={FIELD_LABEL_CLASS}>
                  Delay (ms)
                  <input
                    type="number"
                    min="200"
                    max="10000"
                    step="100"
                    value={settings.delayMs}
                    onChange={(e) => update('delayMs', Math.max(200, Number(e.target.value) || 1200))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
                <label className={`${FIELD_LABEL_CLASS} col-span-2 sm:col-span-1`}>
                  Strategy
                  <select
                    value={settings.strategy}
                    onChange={(e) => update('strategy', e.target.value as BetStrategy)}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  >
                    <option value="fixed">Fixed stake</option>
                    <option value="increase_on_loss">Increase on loss</option>
                    <option value="decrease_on_loss">Decrease on loss</option>
                    <option value="increase_on_win">Increase on win</option>
                    <option value="decrease_on_win">Decrease on win</option>
                  </select>
                </label>
                <label className={FIELD_LABEL_CLASS}>
                  Change factor
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={settings.multiplier}
                    onChange={(e) => update('multiplier', Math.max(0.01, Number(e.target.value) || 1))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
                <label className={FIELD_LABEL_CLASS}>
                  Stop profit (USDT)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={settings.stopProfit}
                    onChange={(e) => update('stopProfit', Math.max(0, Number(e.target.value) || 0))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
                <label className={FIELD_LABEL_CLASS}>
                  Stop loss (USDT)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={settings.stopLoss}
                    onChange={(e) => update('stopLoss', Math.max(0, Number(e.target.value) || 0))}
                    disabled={running}
                    className={FIELD_INPUT_CLASS}
                  />
                </label>
              </div>

              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] text-stone-500 dark:text-stone-400">
                  <span className="font-semibold uppercase tracking-wider">Animation-safe delay</span>
                  <span className="font-mono">
                    {(settings.delayMs / 1000).toFixed(1)}s between rounds
                  </span>
                </div>
                <input
                  type="range"
                  min="200"
                  max="5000"
                  step="100"
                  value={Math.min(5000, settings.delayMs)}
                  onChange={(e) => update('delayMs', Number(e.target.value) || 1200)}
                  disabled={running}
                  className="w-full accent-violet-500 disabled:opacity-50"
                />
              </div>

              {(running || betsPlaced > 0) && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-stone-600 dark:text-stone-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Target className="h-3 w-3 text-violet-500" />
                      {betsPlaced} / {targetBets > 0 ? targetBets : '∞'} bets
                    </span>
                    <span>{currentBet.toFixed(4)} USDT next</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 transition-[width] duration-500"
                      style={{ width: `${targetBets > 0 ? betProgress : running ? 35 : 0}%` }}
                    />
                  </div>
                </div>
              )}

              {stopReason && !running && (
                <div className="mt-2.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 font-mono text-[10.5px] text-stone-600 dark:border-white/[0.08] dark:bg-[#18171A] dark:text-stone-300">
                  Last auto-bet stop: {stopReason}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {running ? (
                  <>
                    <button
                      type="button"
                      onClick={togglePause}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-700 hover:bg-amber-400/20 dark:text-amber-300 cursor-pointer"
                    >
                      {paused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5" />}
                      {paused ? 'Resume Auto Bet' : 'Pause Auto Bet'}
                    </button>
                    <button
                      type="button"
                      onClick={() => stop('Stopped manually')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      Stop Auto Bet
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void start()}
                    disabled={unsupported}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 via-fuchsia-500 to-violet-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {userSignedIn ? 'Start Auto Bet' : 'Sign In to Auto Bet'}
                  </button>
                )}
                <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                  {settings.strategy === 'fixed'
                    ? 'Flat stake every round'
                    : `${settings.strategy.replaceAll('_', ' ')} · ×${settings.multiplier}`}
                </span>
              </div>
            </div>

            {/* Live session stats */}
            <div className="rounded-xl border border-stone-200/80 bg-stone-50/75 p-3 dark:border-white/[0.08] dark:bg-[#111113]/75">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                  <Activity className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Live Session Statistics</span>
                </div>
                <button
                  type="button"
                  onClick={resetPanelAndStats}
                  disabled={running || (rounds === 0 && betsPlaced === 0)}
                  title={running ? 'Stop auto bet before resetting session stats' : 'Reset session statistics'}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[10px] font-semibold text-stone-600 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.09] dark:bg-[#18171A] dark:text-stone-300 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              <div className="rounded-xl border border-stone-200/80 bg-white p-3 dark:border-white/[0.08] dark:bg-[#17161A]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Net profit / loss
                    </div>
                    <div
                      key={sessionStats.profit}
                      className={`animate-game-pop mt-0.5 font-mono text-2xl font-extrabold tabular-nums sm:text-[26px] ${netTone}`}
                    >
                      {formatSignedUsd(sessionStats.profit)}
                    </div>
                  </div>
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                      sessionStats.profit >= 0
                        ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                        : 'border-rose-400/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {sessionStats.profit >= 0 ? (
                      <TrendingUp className="h-5 w-5" />
                    ) : (
                      <TrendingDown className="h-5 w-5" />
                    )}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-stone-200/80 pt-2 text-[10px] dark:border-white/[0.07] sm:grid-cols-3">
                  <div>
                    <span className="block text-stone-500 dark:text-stone-400">Win rate</span>
                    <span className="font-mono font-bold text-stone-900 dark:text-white">
                      {winRate.toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-stone-500 dark:text-stone-400">Record</span>
                    <span className="font-mono font-bold text-stone-900 dark:text-white">
                      {sessionStats.wins}W · {sessionStats.losses}L
                    </span>
                  </div>
                  <div>
                    <span className="block text-stone-500 dark:text-stone-400">Best streak</span>
                    <span className="font-mono font-bold text-stone-900 dark:text-white">
                      {sessionStats.bestWinStreak}W
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-[width] duration-500"
                    style={{ width: `${Math.min(100, winRate)}%` }}
                  />
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-stone-200/70 bg-white/80 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                  <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Total wagered
                  </div>
                  <div className="font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-white">
                    ${formatAmount(sessionStats.wagered)}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200/70 bg-white/80 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                  <div className="text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Total payout
                  </div>
                  <div className="font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-white">
                    ${formatAmount(sessionStats.payout)}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200/70 bg-white/80 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                  <div className="flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    <Trophy className="h-2.5 w-2.5" />
                    Best payout
                  </div>
                  <div className="font-mono text-xs font-bold tabular-nums text-amber-600 dark:text-amber-300">
                    ${formatAmount(sessionStats.bestWin)}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200/70 bg-white/80 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                  <div className="flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    <Clock className="h-2.5 w-2.5" />
                    Session time
                  </div>
                  <div className="font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-white">
                    {formatDuration(elapsedMs)}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white/70 px-2.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                  Current streak
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    sessionStats.currentStreak > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : sessionStats.currentStreak < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {streakLabel}
                </span>
              </div>

              <div className="mt-2.5">
                <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Recent outcomes
                </div>
                {sessionStats.recentResults.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-stone-200 px-2.5 py-2 text-[10.5px] text-stone-500 dark:border-white/[0.09] dark:text-stone-400">
                    Place your first round to start the live session feed.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {sessionStats.recentResults.slice(0, 14).map((won, index) => (
                      <span
                        key={`${sessionStats.rounds}-${index}`}
                        className={`animate-game-pop inline-flex h-6 w-6 items-center justify-center rounded-lg border font-mono text-[10px] font-black ${
                          won
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-400/45 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                        title={`${won ? 'Win' : 'Loss'} · ${index + 1} round${index === 0 ? ' ago' : 's ago'}`}
                      >
                        {won ? 'W' : 'L'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
