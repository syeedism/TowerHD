import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type {
  BetRecord,
  ChronoDropRisk,
  ChronoDropRows,
  ClientUser,
  RainConfig,
  SiteSettings,
  WalletType,
} from '../../../types';
import { BetControls } from '../BetControls';
import { chronoAudio } from './chronoAudio';
import {
  ChronoCanvas,
  type ActiveChronoOrb,
  type ChronoDropOutcome,
} from './ChronoCanvas';
import {
  formatChronoMultiplier,
  getGoldenChancePercent,
  getMaxChronoMultiplier,
} from './chronoMultipliers';
import { DraggableResizablePanel, type PanelRect } from './DraggableResizablePanel';
import { LiveStatsPanel, type ChronoLiveStats } from './LiveStatsPanel';
import { PlaceBetButton } from './PlaceBetButton';

interface ChronoDropGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  siteSettings?: SiteSettings;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  onOpenProvablyFair?: (bet?: BetRecord | null) => void;
}

type PanelId = 'game' | 'bet' | 'auto' | 'stats';

interface AutoBetConfig {
  baseBet: string;
  totalDrops: string;
  paceMs: 450 | 240 | 130;
  onWinIncreasePct: string;
  onLossIncreasePct: string;
  stopOnProfit: string;
  stopOnLoss: string;
}

interface PlayResponse {
  outcome: ChronoDropOutcome;
  multiplier: number;
  payout: number;
  houseEdge: number;
  bet: BetRecord;
  user: ClientUser;
}

const DEFAULT_FLOATING_RECTS: Record<PanelId, PanelRect> = {
  game: { x: 36, y: 82, width: 660, height: 400 },
  bet: { x: 720, y: 82, width: 350, height: 430 },
  auto: { x: 720, y: 528, width: 350, height: 350 },
  stats: { x: 36, y: 540, width: 380, height: 320 },
};

const EMPTY_LIVE_STATS: ChronoLiveStats = {
  totalDrops: 0,
  totalWagered: 0,
  totalPayout: 0,
  wins: 0,
  losses: 0,
  bestMultiplier: 0,
  goldenHits: 0,
  profitSeries: [],
};

export function ChronoDropGame({
  user,
  rates,
  houseEdge = 1,
  siteSettings,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onOpenProvablyFair,
}: ChronoDropGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = useCallback(
    (next: WalletType) => {
      if (onWalletTypeChange) onWalletTypeChange(next);
      else setInternalWalletType(next);
    },
    [onWalletTypeChange]
  );

  const [betAmountStr, setBetAmountStr] = useState('1.00');
  const [risk, setRisk] = useState<ChronoDropRisk>('balanced');
  const [rows, setRows] = useState<ChronoDropRows>(12);
  const [manualBatch, setManualBatch] = useState<1 | 5>(1);
  const [turbo, setTurbo] = useState(false);
  const [localMuted, setLocalMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeOrbs, setActiveOrbs] = useState<ActiveChronoOrb[]>([]);
  const [recentHits, setRecentHits] = useState<
    { id: string; mult: number; golden: boolean; bet: BetRecord }[]
  >([]);
  const [lastSettledBet, setLastSettledBet] = useState<BetRecord | null>(null);

  const [liveStats, setLiveStats] = useState<ChronoLiveStats>(EMPTY_LIVE_STATS);

  const [autoConfig, setAutoConfig] = useState<AutoBetConfig>({
    baseBet: '1.00',
    totalDrops: '20',
    paceMs: 240,
    onWinIncreasePct: '0',
    onLossIncreasePct: '0',
    stopOnProfit: '',
    stopOnLoss: '',
  });
  const [isAutoRunning, setIsAutoRunning] = useState(false);
  const [autoDropsCompleted, setAutoDropsCompleted] = useState(0);
  const [autoSessionProfit, setAutoSessionProfit] = useState(0);
  const [currentAutoBet, setCurrentAutoBet] = useState(1);
  const [autoStopNotice, setAutoStopNotice] = useState<string | null>(null);

  const [floatingPanels, setFloatingPanels] = useState<Record<PanelId, boolean>>({
    game: false,
    bet: false,
    auto: false,
    stats: false,
  });
  const [panelRects, setPanelRects] = useState<Record<PanelId, PanelRect>>(DEFAULT_FLOATING_RECTS);
  const [zOrder, setZOrder] = useState<PanelId[]>(['bet', 'auto', 'stats', 'game']);

  const selectedBalance = useMemo(() => {
    if (!user) return 0;
    if (walletType === 'bonus') return user.bonusBalanceUsdt || 0;
    if (walletType === 'rain') return user.rainBalanceUsdt || 0;
    return user.balances.USDT || 0;
  }, [user, walletType]);

  const userRef = useRef(user);
  userRef.current = user;
  const walletTypeRef = useRef(walletType);
  walletTypeRef.current = walletType;
  const riskRef = useRef(risk);
  riskRef.current = risk;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const turboRef = useRef(turbo);
  turboRef.current = turbo;
  const autoConfigRef = useRef(autoConfig);
  autoConfigRef.current = autoConfig;
  const pendingUserRef = useRef<Map<string, ClientUser>>(new Map());
  const latestServerUserRef = useRef<ClientUser | null>(null);
  const activeCountRef = useRef(0);

  const dropQueueRef = useRef<Promise<void>>(Promise.resolve());
  const autoOrbIdsRef = useRef<Set<string>>(new Set());
  const autoTimerRef = useRef<number | null>(null);
  const batchTimersRef = useRef<number[]>([]);
  const unmountedRef = useRef(false);

  const autoRunStateRef = useRef({
    running: false,
    dropsIssued: 0,
    targetDrops: 0,
    baseBet: 1,
    currentBet: 1,
    sessionProfit: 0,
  });

  useEffect(() => {
    chronoAudio.setEnabled(!localMuted);
  }, [localMuted]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      autoRunStateRef.current.running = false;
      if (autoTimerRef.current !== null) window.clearInterval(autoTimerRef.current);
      batchTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const stopAutoBet = useCallback((reason?: string) => {
    autoRunStateRef.current.running = false;
    setIsAutoRunning(false);
    if (autoTimerRef.current !== null) {
      window.clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (reason) {
      setAutoStopNotice(reason);
    }
  }, []);

  const minBet = siteSettings?.minBetUsdt ?? 0.01;
  const maxBet = siteSettings?.maxBetUsdt ?? 10_000;

  const spawnServerDrop = useCallback(
    (
      overrideBet?: number,
      overrideRisk?: ChronoDropRisk,
      overrideRows?: ChronoDropRows,
      isAutoDrop = false
    ) => {
      dropQueueRef.current = dropQueueRef.current.then(async () => {
        if (unmountedRef.current) return;
        const activeUser = latestServerUserRef.current || userRef.current;
        if (!activeUser) {
          if (isAutoDrop) stopAutoBet('Sign in required');
          onRequireAuth();
          return;
        }
        if (isAutoDrop && !autoRunStateRef.current.running) return;

        const wager = overrideBet ?? (Number(betAmountStr) || 0);
        const targetRisk = overrideRisk ?? riskRef.current;
        const targetRows = overrideRows ?? rowsRef.current;
        const activeWallet = walletTypeRef.current;

        const avail =
          activeWallet === 'bonus'
            ? activeUser.bonusBalanceUsdt || 0
            : activeWallet === 'rain'
              ? activeUser.rainBalanceUsdt || 0
              : activeUser.balances.USDT || 0;

        if (!Number.isFinite(wager) || wager < minBet || wager > maxBet) {
          const msg = `Bet must be between $${minBet.toFixed(2)} and $${maxBet.toLocaleString()} USDT.`;
          setErrorMsg(msg);
          if (isAutoDrop) stopAutoBet(msg);
          return;
        }

        if (wager > avail + 1e-8) {
          const msg = `Insufficient ${activeWallet.toUpperCase()} wallet USDT balance.`;
          setErrorMsg(msg);
          if (isAutoDrop) stopAutoBet('Stopped: Insufficient balance');
          return;
        }

        if (isAutoDrop) {
          const target = autoRunStateRef.current.targetDrops;
          if (target > 0 && autoRunStateRef.current.dropsIssued >= target) {
            stopAutoBet(`Completed ${target} drops`);
            return;
          }
          autoRunStateRef.current.dropsIssued += 1;
          setAutoDropsCompleted(autoRunStateRef.current.dropsIssued);
        }

        try {
          setErrorMsg(null);
          const res = await apiRequest<PlayResponse>('/api/games/chrono-drop/play', {
            method: 'POST',
            body: JSON.stringify({
              betAmount: wager,
              risk: targetRisk,
              rows: targetRows,
              walletType: activeWallet,
            }),
          });

          if (unmountedRef.current) return;

          latestServerUserRef.current = res.user;
          const orbId = res.bet.id;
          pendingUserRef.current.set(orbId, res.user);
          activeCountRef.current += 1;

          if (isAutoDrop) {
            autoOrbIdsRef.current.add(orbId);
          }

          const effectiveTurbo =
            turboRef.current || (isAutoDrop && autoConfigRef.current.paceMs <= 240);
          const durationMs = effectiveTurbo
            ? 380 + targetRows * 12
            : 900 + targetRows * 60;

          const newOrb: ActiveChronoOrb = {
            id: orbId,
            betAmount: res.bet.betAmount,
            risk: targetRisk,
            rows: targetRows,
            outcome: res.outcome,
            betRecord: res.bet,
            payout: res.payout,
            profit: res.bet.profitAmount,
            startTime: performance.now(),
            durationMs,
            lastPlayedStep: -1,
            goldenFlashTriggered: false,
            finished: false,
          };

          chronoAudio.playDropLaunch();
          setActiveOrbs((prev) => [...prev, newOrb]);

          if (
            isAutoDrop &&
            autoRunStateRef.current.targetDrops > 0 &&
            autoRunStateRef.current.dropsIssued >= autoRunStateRef.current.targetDrops
          ) {
            stopAutoBet(`Completed ${autoRunStateRef.current.targetDrops} drops`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'ChronoDrop request failed.';
          setErrorMsg(msg);
          if (isAutoDrop) {
            stopAutoBet(msg);
          }
        }
      });
    },
    [betAmountStr, minBet, maxBet, onRequireAuth, stopAutoBet]
  );

  const handleOrbComplete = useCallback(
    (orb: ActiveChronoOrb) => {
      setActiveOrbs((prev) => prev.filter((o) => o.id !== orb.id));
      activeCountRef.current = Math.max(0, activeCountRef.current - 1);

      const userSnap = pendingUserRef.current.get(orb.id);
      pendingUserRef.current.delete(orb.id);
      if (userSnap) {
        onUserUpdate(userSnap);
      } else if (activeCountRef.current === 0 && latestServerUserRef.current) {
        onUserUpdate(latestServerUserRef.current);
      }

      onBetCompleted(orb.betRecord);
      setLastSettledBet(orb.betRecord);

      setRecentHits((prev) =>
        [
          {
            id: orb.id,
            mult: orb.outcome.finalMultiplier,
            golden: orb.outcome.goldenHit,
            bet: orb.betRecord,
          },
          ...prev,
        ].slice(0, 12)
      );

      setLiveStats((prev) => {
        const nextWagered = prev.totalWagered + orb.betAmount;
        const nextPayout = prev.totalPayout + orb.payout;
        const nextNet = Math.round((nextPayout - nextWagered) * 100) / 100;
        const isWin = orb.outcome.finalMultiplier >= 1;
        return {
          totalDrops: prev.totalDrops + 1,
          totalWagered: Math.round(nextWagered * 100) / 100,
          totalPayout: Math.round(nextPayout * 100) / 100,
          wins: prev.wins + (isWin ? 1 : 0),
          losses: prev.losses + (isWin ? 0 : 1),
          bestMultiplier: Math.max(prev.bestMultiplier, orb.outcome.finalMultiplier),
          goldenHits: prev.goldenHits + (orb.outcome.goldenHit ? 1 : 0),
          profitSeries: [...prev.profitSeries, nextNet].slice(-60),
        };
      });

      if (autoOrbIdsRef.current.has(orb.id)) {
        autoOrbIdsRef.current.delete(orb.id);
        const ar = autoRunStateRef.current;
        ar.sessionProfit = Math.round((ar.sessionProfit + orb.profit) * 100) / 100;
        setAutoSessionProfit(ar.sessionProfit);

        if (ar.running) {
          const cfg = autoConfigRef.current;
          const stopProfit = parseFloat(cfg.stopOnProfit) || 0;
          const stopLoss = parseFloat(cfg.stopOnLoss) || 0;

          if (stopProfit > 0 && ar.sessionProfit >= stopProfit) {
            stopAutoBet(`Stopped: +${stopProfit.toFixed(2)} profit hit`);
            return;
          }
          if (stopLoss > 0 && -ar.sessionProfit >= stopLoss) {
            stopAutoBet(`Stopped: -${stopLoss.toFixed(2)} loss hit`);
            return;
          }

          const isWin = orb.outcome.finalMultiplier >= 1;
          const winPct = parseFloat(cfg.onWinIncreasePct) || 0;
          const lossPct = parseFloat(cfg.onLossIncreasePct) || 0;

          if (isWin) {
            ar.currentBet =
              winPct > 0
                ? Math.round(ar.currentBet * (1 + winPct / 100) * 100) / 100
                : ar.baseBet;
          } else {
            ar.currentBet =
              lossPct > 0
                ? Math.round(ar.currentBet * (1 + lossPct / 100) * 100) / 100
                : ar.baseBet;
          }
          ar.currentBet = Math.max(minBet, ar.currentBet);
          setCurrentAutoBet(ar.currentBet);
        }
      }
    },
    [minBet, onBetCompleted, onUserUpdate, stopAutoBet]
  );

  useEffect(() => {
    if (activeOrbs.length === 0) {
      latestServerUserRef.current = user;
    }
  }, [user, activeOrbs.length]);

  const handleManualDrop = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (isAutoRunning) return;
    const wager = Number(betAmountStr) || 0;
    if (wager <= 0) return;

    if (manualBatch === 5) {
      const delayStep = turbo ? 120 : 210;
      for (let i = 0; i < 5; i++) {
        const t = window.setTimeout(() => {
          spawnServerDrop(wager, risk, rows, false);
        }, i * delayStep);
        batchTimersRef.current.push(t);
      }
      return;
    }

    spawnServerDrop(wager, risk, rows, false);
  };

  const handleToggleAuto = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (isAutoRunning) {
      stopAutoBet('Stopped manually');
      return;
    }

    const baseBet = parseFloat(autoConfig.baseBet) || 0;
    const targetDrops = Math.max(0, parseInt(autoConfig.totalDrops, 10) || 0);
    if (baseBet < minBet || baseBet > selectedBalance + 1e-8) {
      setErrorMsg(`Auto base bet must be between $${minBet.toFixed(2)} and your ${walletType} balance.`);
      return;
    }

    autoOrbIdsRef.current.clear();
    autoRunStateRef.current = {
      running: true,
      dropsIssued: 0,
      targetDrops,
      baseBet,
      currentBet: baseBet,
      sessionProfit: 0,
    };

    setAutoDropsCompleted(0);
    setAutoSessionProfit(0);
    setCurrentAutoBet(baseBet);
    setAutoStopNotice(null);
    setErrorMsg(null);
    setIsAutoRunning(true);

    spawnServerDrop(baseBet, risk, rows, true);
    autoTimerRef.current = window.setInterval(() => {
      const ar = autoRunStateRef.current;
      if (!ar.running) return;
      spawnServerDrop(ar.currentBet, riskRef.current, rowsRef.current, true);
    }, autoConfig.paceMs);
  };

  const focusPanel = (id: PanelId) => {
    setZOrder((prev) => {
      if (prev[prev.length - 1] === id) return prev;
      return [...prev.filter((p) => p !== id), id];
    });
  };

  const togglePanelFloat = (id: PanelId, initialRect?: PanelRect) => {
    setFloatingPanels((prev) => {
      const nextFloating = !prev[id];
      if (nextFloating && initialRect) {
        setPanelRects((r) => ({ ...r, [id]: initialRect }));
      }
      return { ...prev, [id]: nextFloating };
    });
    focusPanel(id);
  };

  const updatePanelRect = (id: PanelId, nextRect: PanelRect) => {
    setPanelRects((prev) => ({ ...prev, [id]: nextRect }));
  };

  const dockAllPanels = () => {
    setFloatingPanels({ game: false, bet: false, auto: false, stats: false });
    setPanelRects(DEFAULT_FLOATING_RECTS);
  };

  const floatAllPanels = () => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const gameW = Math.min(700, Math.max(400, vw - 420));
    const gameH = Math.min(420, Math.max(300, vh - 160));
    const sideW = Math.min(360, Math.max(290, vw - gameW - 64));

    setPanelRects({
      game: { x: 24, y: 80, width: gameW, height: gameH },
      bet: { x: gameW + 40, y: 80, width: sideW, height: 420 },
      auto: { x: gameW + 40, y: 516, width: sideW, height: Math.max(280, vh - 536) },
      stats: { x: 24, y: gameH + 96, width: Math.min(420, gameW), height: 310 },
    });
    setFloatingPanels({ game: true, bet: true, auto: true, stats: true });
  };

  const anyFloating =
    floatingPanels.game || floatingPanels.bet || floatingPanels.auto || floatingPanels.stats;
  const dockedBottomCount = [
    !floatingPanels.bet,
    !floatingPanels.auto,
    !floatingPanels.stats,
  ].filter(Boolean).length;

  const bottomGridColsClass =
    dockedBottomCount === 1
      ? 'grid-cols-1'
      : dockedBottomCount === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';

  const numericBet = Number(betAmountStr) || 0;
  const totalCost = numericBet * manualBatch;
  const maxMult = getMaxChronoMultiplier(risk, rows, houseEdge);
  const goldenChance = getGoldenChancePercent(rows);
  const placeBetDisabled = user
    ? isAutoRunning || numericBet < minBet || totalCost > selectedBalance + 1e-8
    : false;
  const autoBaseNum = parseFloat(autoConfig.baseBet) || 0;
  const autoCanStart = !user || (autoBaseNum >= minBet && autoBaseNum <= selectedBalance + 1e-8);
  const targetDropsNum = parseInt(autoConfig.totalDrops, 10) || 0;

  return (
    <div className="space-y-4">
      <div className="min-h-[42px] px-4 py-1.5 rounded-xl bg-white dark:bg-[#15151a] border border-stone-200 dark:border-amber-500/[0.14] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 overflow-x-auto">
          <span className="text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap shrink-0">
            Recent Multipliers
          </span>
          {recentHits.length === 0 ? (
            <span className="text-xs font-mono text-stone-400 dark:text-stone-500 whitespace-nowrap">
              Awaiting first drop
            </span>
          ) : (
            <div className="flex items-center gap-2 font-mono text-xs whitespace-nowrap">
              {recentHits.map((hit, idx) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => onOpenProvablyFair?.(hit.bet)}
                  title="Inspect provably fair drop"
                  className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                >
                  {idx > 0 && <span className="text-stone-400 dark:text-stone-600">·</span>}
                  <span
                    className={`font-semibold ${
                      hit.golden
                        ? 'text-amber-500 dark:text-amber-400'
                        : hit.mult >= 3
                          ? 'text-orange-500'
                          : hit.mult >= 1
                            ? 'text-stone-900 dark:text-stone-100'
                            : 'text-stone-400'
                    }`}
                  >
                    {formatChronoMultiplier(hit.mult)}
                    {hit.golden ? ' (2×)' : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {anyFloating ? (
            <button
              type="button"
              onClick={dockAllPanels}
              className="min-h-[30px] px-3 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-medium text-amber-700 dark:text-amber-400 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Dock All Panels</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={floatAllPanels}
              className="min-h-[30px] px-3 py-1 rounded-md bg-stone-100 dark:bg-[#1d1d24] hover:bg-stone-200 dark:hover:bg-[#262630] border border-stone-200 dark:border-white/[0.08] text-xs font-medium text-stone-700 dark:text-stone-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Float All</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <DraggableResizablePanel
        id="game"
        title="Game Panel"
        subtitle={`${rows} Rows · ${risk.charAt(0).toUpperCase() + risk.slice(1)} · ${(100 - houseEdge).toFixed(1)}% RTP`}
        isFloating={floatingPanels.game}
        onToggleFloat={(rect) => togglePanelFloat('game', rect)}
        rect={panelRects.game}
        zIndex={40 + zOrder.indexOf('game')}
        onFocus={() => focusPanel('game')}
        onRectChange={(r) => updatePanelRect('game', r)}
        minWidth={340}
        minHeight={300}
        dockedClassName="w-full h-[350px] sm:h-[400px]"
        headerRight={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTurbo((t) => !t)}
              aria-pressed={turbo}
              title="Toggle Turbo Speed"
              className={`min-h-[28px] px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                turbo
                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-600 dark:text-amber-400'
                  : 'bg-stone-200/80 dark:bg-[#22222b] border-stone-300 dark:border-white/[0.08] text-stone-700 dark:text-stone-300'
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>Turbo</span>
            </button>
            <button
              type="button"
              onClick={() => setLocalMuted((m) => !m)}
              aria-label={localMuted || soundFX.muted ? 'Enable ChronoDrop audio' : 'Mute ChronoDrop audio'}
              className="min-h-[28px] min-w-[28px] rounded-md border bg-stone-200/80 dark:bg-[#22222b] border-stone-300 dark:border-white/[0.08] text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
            >
              {localMuted || soundFX.muted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
              )}
            </button>
          </div>
        }
      >
        <ChronoCanvas
          rows={rows}
          risk={risk}
          houseEdge={houseEdge}
          activeOrbs={activeOrbs}
          onOrbComplete={handleOrbComplete}
          turbo={turbo}
        />
      </DraggableResizablePanel>

      <div className="py-0.5">
        <PlaceBetButton
          onClick={handleManualDrop}
          disabled={placeBetDisabled}
          betAmount={numericBet}
          batchCount={manualBatch}
          isAutoRunning={isAutoRunning}
          signedIn={Boolean(user)}
        />
      </div>

      <section
        className={`grid gap-4 items-stretch ${bottomGridColsClass}`}
        aria-label="Game controls and live statistics"
      >
        <DraggableResizablePanel
          id="bet"
          title="Bet Panel"
          subtitle="3-Wallet USDT"
          isFloating={floatingPanels.bet}
          onToggleFloat={(rect) => togglePanelFloat('bet', rect)}
          rect={panelRects.bet}
          zIndex={40 + zOrder.indexOf('bet')}
          onFocus={() => focusPanel('bet')}
          onRectChange={(r) => updatePanelRect('bet', r)}
          minWidth={295}
          minHeight={340}
        >
          <div className="p-4 flex flex-col gap-3.5 h-full justify-between">
            <div className="flex flex-col gap-3.5">
              <BetControls
                user={user}
                rates={rates}
                walletType={walletType}
                setWalletType={setWalletType}
                betAmount={betAmountStr}
                setBetAmount={setBetAmountStr}
                disabled={isAutoRunning}
              />

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
                  <span className="font-medium">Chamber Risk</span>
                  <span className="font-mono">Max: {formatChronoMultiplier(maxMult)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-[#0e0e12] rounded-lg border border-stone-200 dark:border-white/[0.06]">
                  {(
                    [
                      { id: 'steady', label: 'Steady', activeClass: 'bg-[#d92b2b] text-white' },
                      { id: 'balanced', label: 'Balanced', activeClass: 'bg-[#f5b81d] text-[#0d0d10]' },
                      { id: 'surge', label: 'Surge', activeClass: 'bg-[#e85d1a] text-white' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={activeOrbs.length > 0 || isAutoRunning}
                      onClick={() => setRisk(item.id)}
                      className={`min-h-[34px] px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                        risk === item.id
                          ? item.activeClass
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
                    <span>Depth</span>
                    <span className="font-mono">2×: {goldenChance}%</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-[#0e0e12] rounded-lg border border-stone-200 dark:border-white/[0.06]">
                    {([8, 12, 16] as ChronoDropRows[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={activeOrbs.length > 0 || isAutoRunning}
                        onClick={() => setRows(r)}
                        className={`min-h-[32px] px-1 rounded-md text-xs font-mono font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                          rows === r
                            ? 'bg-white dark:bg-[#262632] text-stone-950 dark:text-white border border-stone-300 dark:border-white/[0.14]'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        {r}R
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
                    <span>Burst</span>
                    <span className="font-mono">{totalCost.toFixed(2)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-[#0e0e12] rounded-lg border border-stone-200 dark:border-white/[0.06]">
                    {([1, 5] as const).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setManualBatch(b)}
                        className={`min-h-[32px] px-2 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                          manualBatch === b
                            ? 'bg-white dark:bg-[#262632] text-stone-950 dark:text-white border border-stone-300 dark:border-white/[0.14]'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        {b}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 pt-2 border-t border-stone-200 dark:border-white/[0.06]">
              <span className="font-mono truncate max-w-[180px]">
                {user
                  ? `${user.fairness.serverSeedHash.slice(0, 10)}… · #${user.fairness.nonce}`
                  : 'Sign in to play USDT'}
              </span>
              <button
                type="button"
                onClick={() => onOpenProvablyFair?.(lastSettledBet)}
                className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verify</span>
              </button>
            </div>
          </div>
        </DraggableResizablePanel>

        <DraggableResizablePanel
          id="auto"
          title="Auto Bet"
          subtitle={isAutoRunning ? 'Running' : 'Automated'}
          isFloating={floatingPanels.auto}
          onToggleFloat={(rect) => togglePanelFloat('auto', rect)}
          rect={panelRects.auto}
          zIndex={40 + zOrder.indexOf('auto')}
          onFocus={() => focusPanel('auto')}
          onRectChange={(r) => updatePanelRect('auto', r)}
          minWidth={295}
          minHeight={340}
        >
          <div className="p-4 flex flex-col gap-3 h-full justify-between">
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-auto-base" className="text-[11px] font-medium text-stone-600 dark:text-stone-300">
                    Base Bet (USDT)
                  </label>
                  <input
                    id="th-chrono-auto-base"
                    type="number"
                    min={minBet}
                    step="0.1"
                    disabled={isAutoRunning}
                    value={autoConfig.baseBet}
                    onChange={(e) => setAutoConfig((c) => ({ ...c, baseBet: e.target.value }))}
                    className="min-h-[36px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] focus:border-amber-400 rounded-lg px-2.5 py-1 text-xs font-mono font-semibold text-stone-900 dark:text-white focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-auto-drops" className="text-[11px] font-medium text-stone-600 dark:text-stone-300">
                    Drops (0 = ∞)
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="th-chrono-auto-drops"
                      type="number"
                      min="0"
                      step="5"
                      disabled={isAutoRunning}
                      value={autoConfig.totalDrops}
                      onChange={(e) => setAutoConfig((c) => ({ ...c, totalDrops: e.target.value }))}
                      className="w-full min-w-0 min-h-[36px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] focus:border-amber-400 rounded-lg px-2.5 py-1 text-xs font-mono font-semibold text-stone-900 dark:text-white focus:outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={isAutoRunning}
                      onClick={() => setAutoConfig((c) => ({ ...c, totalDrops: '0' }))}
                      className="min-h-[36px] px-2.5 rounded-lg bg-stone-200 dark:bg-[#1d1d24] border border-stone-300 dark:border-white/[0.08] text-xs font-mono text-stone-800 dark:text-stone-200 disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      ∞
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] text-stone-600 dark:text-stone-400">
                  <span>Drop Pace</span>
                  <span className="font-mono">{autoConfig.paceMs}ms</span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-[#0e0e12] rounded-lg border border-stone-200 dark:border-white/[0.06]">
                  {(
                    [
                      { ms: 450, label: 'Normal' },
                      { ms: 240, label: 'Fast' },
                      { ms: 130, label: 'Hyper' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.ms}
                      type="button"
                      onClick={() => setAutoConfig((c) => ({ ...c, paceMs: p.ms }))}
                      className={`min-h-[30px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        autoConfig.paceMs === p.ms
                          ? 'bg-white dark:bg-[#262632] text-stone-950 dark:text-white border border-stone-300 dark:border-white/[0.14]'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-win-pct" className="text-[11px] text-stone-500 dark:text-stone-400">
                    On Win (+% · 0=Reset)
                  </label>
                  <input
                    id="th-chrono-win-pct"
                    type="number"
                    min="0"
                    max="500"
                    step="5"
                    disabled={isAutoRunning}
                    value={autoConfig.onWinIncreasePct}
                    onChange={(e) =>
                      setAutoConfig((c) => ({ ...c, onWinIncreasePct: e.target.value }))
                    }
                    className="min-h-[34px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-mono text-stone-900 dark:text-white focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-loss-pct" className="text-[11px] text-stone-500 dark:text-stone-400">
                    On Loss (+% · 0=Reset)
                  </label>
                  <input
                    id="th-chrono-loss-pct"
                    type="number"
                    min="0"
                    max="500"
                    step="5"
                    disabled={isAutoRunning}
                    value={autoConfig.onLossIncreasePct}
                    onChange={(e) =>
                      setAutoConfig((c) => ({ ...c, onLossIncreasePct: e.target.value }))
                    }
                    className="min-h-[34px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-mono text-stone-900 dark:text-white focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-stop-profit" className="text-[11px] text-stone-500 dark:text-stone-400">
                    Stop Profit (USDT)
                  </label>
                  <input
                    id="th-chrono-stop-profit"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Off"
                    disabled={isAutoRunning}
                    value={autoConfig.stopOnProfit}
                    onChange={(e) =>
                      setAutoConfig((c) => ({ ...c, stopOnProfit: e.target.value }))
                    }
                    className="min-h-[34px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-mono text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="th-chrono-stop-loss" className="text-[11px] text-stone-500 dark:text-stone-400">
                    Stop Loss (USDT)
                  </label>
                  <input
                    id="th-chrono-stop-loss"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Off"
                    disabled={isAutoRunning}
                    value={autoConfig.stopOnLoss}
                    onChange={(e) =>
                      setAutoConfig((c) => ({ ...c, stopOnLoss: e.target.value }))
                    }
                    className="min-h-[34px] bg-stone-50 dark:bg-[#0e0e12] border border-stone-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-mono text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={!isAutoRunning && !autoCanStart}
                onClick={handleToggleAuto}
                className={`w-full min-h-[42px] px-4 py-2 rounded-lg font-display font-bold text-sm transition-all whitespace-nowrap cursor-pointer ${
                  isAutoRunning
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : autoCanStart
                      ? 'bg-[#e85d1a] hover:bg-orange-500 text-white'
                      : 'bg-stone-300 dark:bg-[#25252e] text-stone-500 cursor-not-allowed'
                }`}
              >
                {!user ? 'Sign In for Auto Bet' : isAutoRunning ? 'Stop Auto Bet' : 'Start Auto Bet'}
              </button>

              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 pt-1 border-t border-stone-200 dark:border-white/[0.06] font-mono">
                <span className="truncate">
                  {isAutoRunning
                    ? `Drop ${autoDropsCompleted}/${targetDropsNum > 0 ? targetDropsNum : '∞'} · Bet ${currentAutoBet.toFixed(2)}`
                    : autoStopNotice || `Ready · ${walletType.toUpperCase()} wallet`}
                </span>
                <span
                  className={
                    autoSessionProfit > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : autoSessionProfit < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : ''
                  }
                >
                  {autoSessionProfit >= 0 ? '+' : ''}
                  {autoSessionProfit.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </DraggableResizablePanel>

        <DraggableResizablePanel
          id="stats"
          title="Live Stat"
          subtitle="Session"
          isFloating={floatingPanels.stats}
          onToggleFloat={(rect) => togglePanelFloat('stats', rect)}
          rect={panelRects.stats}
          zIndex={40 + zOrder.indexOf('stats')}
          onFocus={() => focusPanel('stats')}
          onRectChange={(r) => updatePanelRect('stats', r)}
          minWidth={290}
          minHeight={290}
          headerRight={
            <button
              type="button"
              onClick={() => setLiveStats(EMPTY_LIVE_STATS)}
              className="min-h-[28px] px-2 py-1 rounded-md bg-stone-200/80 dark:bg-[#22222b] border border-stone-300 dark:border-white/[0.08] text-[11px] font-medium text-stone-700 dark:text-stone-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          }
        >
          <LiveStatsPanel stats={liveStats} />
        </DraggableResizablePanel>
      </section>
    </div>
  );
}
