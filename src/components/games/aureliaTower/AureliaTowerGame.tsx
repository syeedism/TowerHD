import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  CloudRain,
  Crown,
  Diamond,
  Flame,
  Gift,
  Layers,
  Music,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import { soundFX } from '../../../lib/sound';
import type {
  AureliaTowerRisk,
  AureliaTowerSession,
  BetRecord,
  ClientUser,
  RainConfig,
  WalletType,
} from '../../../types';
import { formatCryptoAmount } from '../../CryptoIcon';
import { aureliaAudio } from './aureliaAudio';
import {
  AureliaDockablePanel,
  AureliaFixAllIcon,
  type AureliaPanelId,
  type FloatingGeometry,
} from './AureliaDockablePanel';
import {
  AURELIA_FLOORS,
  AURELIA_RISK_CONFIGS,
  computeNextAutoBetAmount,
  getAureliaFloorMultiplier,
  getAureliaMultiplierTable,
  pickAutoTileForFloor,
  shouldStopAutoBet,
  type AutoBetConfig,
  type AutoBetStrategy,
  type LiveRoundEntry,
} from './aureliaLogic';

interface AureliaTowerGameProps {
  user: ClientUser | null;
  rates: RainConfig['rates'];
  houseEdge?: number;
  walletType?: WalletType;
  onWalletTypeChange?: (w: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  onOpenProvablyFair?: (bet?: BetRecord | null) => void;
}

interface RoundRevealState {
  status: 'busted' | 'cashed_out';
  floors: number[][]; // bomb indices per floor 0..8
  clearedFloors: number[]; // picked safe col per cleared floor
  failedFloor?: number;
  failedCol?: number;
  multiplier: number;
  payout?: number;
}

const DEFAULT_FLOATING_GEOMETRY: Record<AureliaPanelId, FloatingGeometry> = {
  board: { x: 40, y: 78, width: 470, height: 560 },
  bet: { x: 530, y: 78, width: 390, height: 420 },
  autobet: { x: 530, y: 310, width: 390, height: 470 },
  stats: { x: 140, y: 120, width: 420, height: 460 },
};

const QUICK_BET_CHIPS = [1, 5, 10, 25, 100];

export function AureliaTowerGame({
  user,
  houseEdge = 1,
  walletType: controlledWalletType,
  onWalletTypeChange,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onOpenProvablyFair,
}: AureliaTowerGameProps) {
  const [internalWalletType, setInternalWalletType] = useState<WalletType>('main');
  const walletType = controlledWalletType ?? internalWalletType;
  const setWalletType = useCallback(
    (next: WalletType) => {
      if (onWalletTypeChange) onWalletTypeChange(next);
      else setInternalWalletType(next);
    },
    [onWalletTypeChange]
  );

  // Core game state
  const [betAmountStr, setBetAmountStr] = useState('5.00');
  const [risk, setRisk] = useState<AureliaTowerRisk>('medium');
  const [activeSession, setActiveSession] = useState<AureliaTowerSession | null>(null);
  const [revealState, setRevealState] = useState<RoundRevealState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [floorFlash, setFloorFlash] = useState<{ floor: number; mult: number; key: number } | null>(null);

  // Panel visibility + Float / Fix state
  const [visiblePanels, setVisiblePanels] = useState<Record<AureliaPanelId, boolean>>({
    board: true,
    bet: true,
    autobet: true,
    stats: true,
  });
  const [floatingPanels, setFloatingPanels] = useState<Record<AureliaPanelId, boolean>>({
    board: false,
    bet: false,
    autobet: false,
    stats: false,
  });
  const [panelGeometries, setPanelGeometries] = useState<Record<AureliaPanelId, FloatingGeometry>>(
    () => {
      if (typeof window === 'undefined') return DEFAULT_FLOATING_GEOMETRY;
      const vw = window.innerWidth;
      return {
        board: {
          x: Math.max(12, Math.min(40, vw - 480)),
          y: 78,
          width: Math.min(460, vw - 24),
          height: 550,
        },
        bet: {
          x: Math.max(12, Math.min(520, vw - 400)),
          y: 84,
          width: Math.min(390, vw - 24),
          height: 410,
        },
        autobet: {
          x: Math.max(12, Math.min(540, vw - 400)),
          y: 240,
          width: Math.min(390, vw - 24),
          height: 470,
        },
        stats: {
          x: Math.max(12, Math.min(180, vw - 420)),
          y: 120,
          width: Math.min(410, vw - 24),
          height: 450,
        },
      };
    }
  );
  const [panelZOrder, setPanelZOrder] = useState<AureliaPanelId[]>(['board', 'bet', 'autobet', 'stats']);

  // Audio state
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [sfxVolume, setSfxVolume] = useState(0.72);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.4);
  const audioMutedGlobally = soundFX.muted;

  // Auto Bet state
  const [autoConfig, setAutoConfig] = useState<AutoBetConfig>({
    roundsLimit: 10,
    targetFloor: 3,
    strategy: 'random',
    fixedCol: 0,
    onWinMode: 'reset',
    onWinIncreasePct: 0,
    onLossMode: 'reset',
    onLossIncreasePct: 50,
    stopOnProfit: 0,
    stopOnLoss: 0,
  });
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStatusMsg, setAutoStatusMsg] = useState('');
  const [autoRoundsDone, setAutoRoundsDone] = useState(0);
  const autoStopRef = useRef(false);
  const unmountedRef = useRef(false);

  // Live Stats state
  const [roundHistory, setRoundHistory] = useState<LiveRoundEntry[]>([]);

  const selectedBalance = useMemo(() => {
    if (!user) return 0;
    if (walletType === 'rain') return user.rainBalanceUsdt || 0;
    if (walletType === 'bonus') return user.bonusBalanceUsdt || 0;
    return user.balances.USDT || 0;
  }, [user, walletType]);

  const riskConfig = AURELIA_RISK_CONFIGS[activeSession ? activeSession.risk : risk];
  const multiplierTable = useMemo(
    () => getAureliaMultiplierTable(activeSession ? activeSession.risk : risk, houseEdge),
    [activeSession, risk, houseEdge]
  );

  // Sync audio settings with aureliaAudio engine (respecting global mute without starting AudioContext prematurely)
  useEffect(() => {
    aureliaAudio.updateSettings({
      sfxEnabled,
      sfxVolume,
      musicEnabled,
      musicVolume,
      globalMuted: soundFX.muted,
    });
  }, [sfxEnabled, sfxVolume, musicEnabled, musicVolume, audioMutedGlobally]);

  useEffect(() => {
    const id = window.setInterval(() => {
      aureliaAudio.updateSettings({ globalMuted: soundFX.muted });
    }, 300);
    return () => window.clearInterval(id);
  }, []);

  // Dispose audio on unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      autoStopRef.current = true;
      aureliaAudio.dispose();
    };
  }, []);

  // Fetch active server state on mount or user change
  useEffect(() => {
    if (!user?.id) {
      setActiveSession(null);
      return;
    }
    let cancelled = false;
    void apiRequest<{ session: AureliaTowerSession | null; user: ClientUser }>(
      '/api/games/aurelia-tower/state'
    )
      .then((res) => {
        if (cancelled) return;
        setActiveSession(res.session);
        if (res.session) {
          setRisk(res.session.risk);
          setBetAmountStr(formatCryptoAmount(res.session.betAmount, 'USDT'));
          if (!controlledWalletType && res.session.walletType) {
            setInternalWalletType(res.session.walletType);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id, controlledWalletType]);

  // Ensure fixedCol remains valid when risk changes
  useEffect(() => {
    if (autoConfig.fixedCol >= AURELIA_RISK_CONFIGS[risk].cols) {
      setAutoConfig((prev) => ({ ...prev, fixedCol: 0 }));
    }
  }, [risk, autoConfig.fixedCol]);

  const recordFinishedRound = useCallback(
    (entry: LiveRoundEntry) => {
      setRoundHistory((prev) => [entry, ...prev].slice(0, 60));
      if (entry.betRecord) {
        onBetCompleted(entry.betRecord);
      }
    },
    [onBetCompleted]
  );

  // Manual Start
  const handleStartManual = useCallback(async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (loading || activeSession || autoRunning) return;
    aureliaAudio.unlockAndStart();
    const numericBet = Number(betAmountStr);
    if (!Number.isFinite(numericBet) || numericBet <= 0) {
      setError('Enter a valid wager amount.');
      return;
    }
    if (numericBet > selectedBalance + 1e-8) {
      setError('Insufficient balance in selected wallet.');
      return;
    }

    setError('');
    setRevealState(null);
    setLoading(true);
    try {
      aureliaAudio.playBetPlace();
      const res = await apiRequest<{ session: AureliaTowerSession; user: ClientUser }>(
        '/api/games/aurelia-tower/start',
        {
          method: 'POST',
          body: JSON.stringify({
            betAmount: numericBet,
            risk,
            walletType,
          }),
        }
      );
      onUserUpdate(res.user);
      setActiveSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Aurelia Tower.');
    } finally {
      setLoading(false);
    }
  }, [
    user,
    onRequireAuth,
    loading,
    activeSession,
    autoRunning,
    betAmountStr,
    selectedBalance,
    risk,
    walletType,
    onUserUpdate,
  ]);

  // Manual Pick Tile
  const handlePickTile = useCallback(
    async (colIndex: number) => {
      if (!activeSession || loading || autoRunning) return;
      aureliaAudio.unlockAndStart();
      setError('');
      setLoading(true);
      try {
        const res = await apiRequest<{
          status: 'active' | 'busted' | 'cashed_out';
          floor?: number;
          colIndex?: number;
          floors?: number[][];
          clearedFloors: number[];
          currentFloor?: number;
          multiplier: number;
          payout?: number;
          bet?: BetRecord;
          user: ClientUser;
        }>('/api/games/aurelia-tower/pick', {
          method: 'POST',
          body: JSON.stringify({ colIndex }),
        });

        onUserUpdate(res.user);

        if (res.status === 'active') {
          const clearedCount = res.clearedFloors.length;
          aureliaAudio.playClimbSafe(clearedCount);
          setFloorFlash({ floor: clearedCount - 1, mult: res.multiplier, key: Date.now() });
          setActiveSession((prev) =>
            prev
              ? {
                  ...prev,
                  clearedFloors: res.clearedFloors,
                  currentFloor: res.currentFloor ?? clearedCount,
                  multiplier: res.multiplier,
                }
              : null
          );
        } else if (res.status === 'busted') {
          aureliaAudio.playMineHit();
          const betAmt = activeSession.betAmount;
          const usedRisk = activeSession.risk;
          setActiveSession(null);
          setRevealState({
            status: 'busted',
            floors: res.floors || [],
            clearedFloors: res.clearedFloors,
            failedFloor: res.floor,
            failedCol: colIndex,
            multiplier: 0,
            payout: 0,
          });
          recordFinishedRound({
            id: res.bet?.id || `r_${Date.now()}`,
            risk: usedRisk,
            betAmount: betAmt,
            multiplier: 0,
            payout: 0,
            profit: -betAmt,
            won: false,
            floorsCleared: res.clearedFloors.length,
            timestamp: Date.now(),
            betRecord: res.bet,
          });
        } else if (res.status === 'cashed_out') {
          // Summit reached!
          aureliaAudio.playSummitWin();
          const betAmt = activeSession.betAmount;
          const usedRisk = activeSession.risk;
          const payout = res.payout ?? 0;
          setActiveSession(null);
          setRevealState({
            status: 'cashed_out',
            floors: res.floors || [],
            clearedFloors: res.clearedFloors,
            multiplier: res.multiplier,
            payout,
          });
          recordFinishedRound({
            id: res.bet?.id || `r_${Date.now()}`,
            risk: usedRisk,
            betAmount: betAmt,
            multiplier: res.multiplier,
            payout,
            profit: payout - betAmt,
            won: true,
            floorsCleared: res.clearedFloors.length,
            timestamp: Date.now(),
            betRecord: res.bet,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to pick tile.');
      } finally {
        setLoading(false);
      }
    },
    [activeSession, loading, autoRunning, onUserUpdate, recordFinishedRound]
  );

  // Manual Cashout
  const handleCashoutManual = useCallback(async () => {
    if (!activeSession || activeSession.clearedFloors.length < 1 || loading || autoRunning) return;
    aureliaAudio.unlockAndStart();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        status: 'cashed_out';
        floors: number[][];
        clearedFloors: number[];
        multiplier: number;
        payout: number;
        bet: BetRecord;
        user: ClientUser;
      }>('/api/games/aurelia-tower/cashout', { method: 'POST' });

      aureliaAudio.playCashOut();
      const betAmt = activeSession.betAmount;
      const usedRisk = activeSession.risk;
      onUserUpdate(res.user);
      setActiveSession(null);
      setRevealState({
        status: 'cashed_out',
        floors: res.floors,
        clearedFloors: res.clearedFloors,
        multiplier: res.multiplier,
        payout: res.payout,
      });
      recordFinishedRound({
        id: res.bet?.id || `r_${Date.now()}`,
        risk: usedRisk,
        betAmount: betAmt,
        multiplier: res.multiplier,
        payout: res.payout,
        profit: res.payout - betAmt,
        won: true,
        floorsCleared: res.clearedFloors.length,
        timestamp: Date.now(),
        betRecord: res.bet,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cash out.');
    } finally {
      setLoading(false);
    }
  }, [activeSession, loading, autoRunning, onUserUpdate, recordFinishedRound]);

  // Keyboard shortcuts (1-4 pick column, Space start/cashout)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (autoRunning) return;

      if (activeSession) {
        const num = Number(e.key);
        const cols = AURELIA_RISK_CONFIGS[activeSession.risk].cols;
        if (num >= 1 && num <= cols) {
          e.preventDefault();
          void handlePickTile(num - 1);
          return;
        }
        if (e.code === 'Space' && activeSession.clearedFloors.length >= 1) {
          e.preventDefault();
          void handleCashoutManual();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        void handleStartManual();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, autoRunning, handlePickTile, handleCashoutManual, handleStartManual]);

  // Automated multi-round Auto Bet runner
  const handleStartAutoBet = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (activeSession) {
      setError('Finish your active manual climb before starting Auto Bet.');
      return;
    }
    aureliaAudio.unlockAndStart();

    const baseBet = Math.max(0.01, Number(betAmountStr) || 0);
    if (!Number.isFinite(baseBet) || baseBet <= 0) {
      setError('Enter a valid base bet amount for Auto Bet.');
      return;
    }
    if (baseBet > selectedBalance + 1e-8) {
      setError('Insufficient balance in selected wallet.');
      return;
    }

    setError('');
    autoStopRef.current = false;
    setAutoRunning(true);
    setAutoRoundsDone(0);
    setAutoStatusMsg('Auto Bet active...');

    let currentBet = baseBet;
    let roundsPlayed = 0;
    let sessionProfit = 0;
    let latestWalletBal = selectedBalance;

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    try {
      while (!autoStopRef.current && !unmountedRef.current) {
        const stopCheck = shouldStopAutoBet(
          autoConfig,
          { roundsPlayed, sessionProfit },
          currentBet,
          latestWalletBal
        );
        if (stopCheck.stop) {
          setAutoStatusMsg(stopCheck.reason || 'Auto Bet stopped.');
          break;
        }

        setRevealState(null);
        setBetAmountStr(currentBet.toFixed(2));
        aureliaAudio.playBetPlace();

        const startRes = await apiRequest<{ session: AureliaTowerSession; user: ClientUser }>(
          '/api/games/aurelia-tower/start',
          {
            method: 'POST',
            body: JSON.stringify({
              betAmount: currentBet,
              risk,
              walletType,
            }),
          }
        );

        if (unmountedRef.current) break;
        onUserUpdate(startRes.user);
        setActiveSession(startRes.session);

        let roundWon = false;
        let roundPayout = 0;
        let roundMult = 0;
        let busted = false;
        let cleared: number[] = [];
        let finalFloors: number[][] = [];
        let lastBetRecord: BetRecord | undefined;

        for (let f = 0; f < autoConfig.targetFloor; f++) {
          if (unmountedRef.current || (f > 0 && autoStopRef.current)) break;
          await sleep(230);
          if (unmountedRef.current || (f > 0 && autoStopRef.current)) break;

          const col = pickAutoTileForFloor(risk, f, autoConfig.strategy, autoConfig.fixedCol);
          const pickRes = await apiRequest<{
            status: 'active' | 'busted' | 'cashed_out';
            floor?: number;
            floors?: number[][];
            clearedFloors: number[];
            currentFloor?: number;
            multiplier: number;
            payout?: number;
            bet?: BetRecord;
            user: ClientUser;
          }>('/api/games/aurelia-tower/pick', {
            method: 'POST',
            body: JSON.stringify({ colIndex: col }),
          });

          if (unmountedRef.current) break;
          onUserUpdate(pickRes.user);
          latestWalletBal =
            walletType === 'rain'
              ? pickRes.user.rainBalanceUsdt || 0
              : walletType === 'bonus'
                ? pickRes.user.bonusBalanceUsdt || 0
                : pickRes.user.balances.USDT || 0;

          if (pickRes.status === 'active') {
            cleared = pickRes.clearedFloors;
            aureliaAudio.playClimbSafe(cleared.length);
            setFloorFlash({ floor: cleared.length - 1, mult: pickRes.multiplier, key: Date.now() });
            setActiveSession((prev) =>
              prev
                ? {
                    ...prev,
                    clearedFloors: cleared,
                    currentFloor: pickRes.currentFloor ?? cleared.length,
                    multiplier: pickRes.multiplier,
                  }
                : null
            );
          } else if (pickRes.status === 'busted') {
            busted = true;
            cleared = pickRes.clearedFloors;
            finalFloors = pickRes.floors || [];
            lastBetRecord = pickRes.bet;
            aureliaAudio.playMineHit();
            setActiveSession(null);
            setRevealState({
              status: 'busted',
              floors: finalFloors,
              clearedFloors: cleared,
              failedFloor: pickRes.floor,
              failedCol: col,
              multiplier: 0,
              payout: 0,
            });
            break;
          } else if (pickRes.status === 'cashed_out') {
            roundWon = true;
            cleared = pickRes.clearedFloors;
            finalFloors = pickRes.floors || [];
            roundPayout = pickRes.payout ?? 0;
            roundMult = pickRes.multiplier;
            lastBetRecord = pickRes.bet;
            aureliaAudio.playSummitWin();
            setActiveSession(null);
            setRevealState({
              status: 'cashed_out',
              floors: finalFloors,
              clearedFloors: cleared,
              multiplier: roundMult,
              payout: roundPayout,
            });
            break;
          }
        }

        // If stopped mid-round with >= 1 cleared floor and not busted/cashed yet, cash out cleanly!
        if (!busted && !roundWon && cleared.length >= 1) {
          await sleep(160);
          const cashRes = await apiRequest<{
            status: 'cashed_out';
            floors: number[][];
            clearedFloors: number[];
            multiplier: number;
            payout: number;
            bet: BetRecord;
            user: ClientUser;
          }>('/api/games/aurelia-tower/cashout', { method: 'POST' });

          onUserUpdate(cashRes.user);
          latestWalletBal =
            walletType === 'rain'
              ? cashRes.user.rainBalanceUsdt || 0
              : walletType === 'bonus'
                ? cashRes.user.bonusBalanceUsdt || 0
                : cashRes.user.balances.USDT || 0;
          roundWon = true;
          roundPayout = cashRes.payout;
          roundMult = cashRes.multiplier;
          cleared = cashRes.clearedFloors;
          finalFloors = cashRes.floors;
          lastBetRecord = cashRes.bet;
          aureliaAudio.playCashOut();
          setActiveSession(null);
          setRevealState({
            status: 'cashed_out',
            floors: finalFloors,
            clearedFloors: cleared,
            multiplier: roundMult,
            payout: roundPayout,
          });
        }

        const roundProfit = roundWon ? roundPayout - currentBet : -currentBet;
        sessionProfit += roundProfit;
        roundsPlayed += 1;
        setAutoRoundsDone(roundsPlayed);

        recordFinishedRound({
          id: lastBetRecord?.id || `auto_${Date.now()}_${roundsPlayed}`,
          risk,
          betAmount: currentBet,
          multiplier: roundWon ? roundMult : 0,
          payout: roundPayout,
          profit: roundProfit,
          won: roundWon,
          floorsCleared: cleared.length,
          timestamp: Date.now(),
          betRecord: lastBetRecord,
        });

        currentBet = computeNextAutoBetAmount(
          baseBet,
          currentBet,
          roundWon,
          autoConfig,
          latestWalletBal
        );

        await sleep(340);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto Bet stopped due to error.');
      setAutoStatusMsg('Auto Bet paused.');
    } finally {
      setAutoRunning(false);
    }
  };

  const handleStopAutoBet = () => {
    autoStopRef.current = true;
    setAutoStatusMsg('Stopping after current floor...');
  };

  // Dockable panel handlers
  const handleToggleFloat = useCallback((id: AureliaPanelId) => {
    setFloatingPanels((prev) => ({ ...prev, [id]: !prev[id] }));
    setPanelZOrder((prev) => [...prev.filter((p) => p !== id), id]);
  }, []);

  const handleBringToFront = useCallback((id: AureliaPanelId) => {
    setPanelZOrder((prev) => {
      if (prev[prev.length - 1] === id) return prev;
      return [...prev.filter((p) => p !== id), id];
    });
  }, []);

  const handleGeometryChange = useCallback((id: AureliaPanelId, next: FloatingGeometry) => {
    setPanelGeometries((prev) => ({ ...prev, [id]: next }));
  }, []);

  const handleFixAll = () => {
    aureliaAudio.unlockAndStart();
    aureliaAudio.playPanelToggle();
    setFloatingPanels({ board: false, bet: false, autobet: false, stats: false });
    setVisiblePanels({ board: true, bet: true, autobet: true, stats: true });
  };

  const anyFloating = Object.values(floatingPanels).some(Boolean);

  // Live Stats derived values
  const liveStats = useMemo(() => {
    let wagered = 0;
    let profit = 0;
    let wins = 0;
    let bestMult = 0;
    const chrono = [...roundHistory].reverse();
    const curve: number[] = [0];
    let runningProfit = 0;
    for (const r of chrono) {
      wagered += r.betAmount;
      profit += r.profit;
      runningProfit += r.profit;
      curve.push(runningProfit);
      if (r.won) wins += 1;
      if (r.multiplier > bestMult) bestMult = r.multiplier;
    }
    const losses = roundHistory.length - wins;
    const winRate = roundHistory.length > 0 ? (wins / roundHistory.length) * 100 : 0;
    return { wagered, profit, wins, losses, winRate, bestMult, curve };
  }, [roundHistory]);

  // SVG Profit Trajectory path
  const sparkline = useMemo(() => {
    const pts = liveStats.curve;
    const w = 320;
    const h = 84;
    if (pts.length < 2) {
      return { line: `M 0 ${h / 2} L ${w} ${h / 2}`, area: '', zeroY: h / 2 };
    }
    const min = Math.min(0, ...pts);
    const max = Math.max(0, ...pts);
    const span = Math.max(1e-4, max - min);
    const toY = (v: number) => h - 8 - ((v - min) / span) * (h - 16);
    const coords = pts.map((v, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = toY(v);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M ${coords.join(' L ')}`;
    const area = `${line} L ${w},${h} L 0,${h} Z`;
    const zeroY = toY(0);
    return { line, area, zeroY };
  }, [liveStats.curve]);

  const parsedBet = Math.max(0, Number(betAmountStr) || 0);
  const canCashout = Boolean(activeSession && activeSession.clearedFloors.length >= 1 && !autoRunning);
  const currentCashoutPayout = activeSession
    ? activeSession.betAmount * activeSession.multiplier
    : 0;
  const rtpDisplay = (100 - houseEdge).toFixed(1);

  const walletBadgeMeta =
    walletType === 'rain'
      ? { label: 'Rain USDT', color: 'text-sky-300', border: 'border-sky-500/40 bg-sky-500/10' }
      : walletType === 'bonus'
        ? { label: 'Bonus USDT', color: 'text-rose-300', border: 'border-rose-500/40 bg-rose-500/10' }
        : { label: 'Main USDT', color: 'text-[#F5C438]', border: 'border-[#F5C438]/40 bg-[#F5C438]/10' };

  const adjustBet = (mult: number) => {
    aureliaAudio.unlockAndStart();
    aureliaAudio.playClick();
    const next = Math.max(0.01, Math.min(selectedBalance || 10000, (parsedBet || 1) * mult));
    setBetAmountStr(next.toFixed(2));
  };

  const renderCtaContent = () => {
    if (autoRunning) {
      return (
        <span className="flex items-center justify-center gap-2 font-extrabold tracking-wide text-stone-950">
          <Zap className="w-4 h-4 animate-pulse" />
          <span>AUTO CLIMBING ({autoRoundsDone})</span>
        </span>
      );
    }
    if (canCashout && activeSession) {
      return (
        <span className="flex items-center justify-center gap-2.5 font-extrabold tracking-wide text-stone-950">
          <Crown className="w-4 h-4" />
          <span>CASH OUT</span>
          <span className="px-2 py-0.5 rounded-md bg-black/20 text-white font-mono text-xs tabular-nums">
            ${currentCashoutPayout.toFixed(2)} ({activeSession.multiplier.toFixed(2)}x)
          </span>
        </span>
      );
    }
    if (activeSession) {
      return (
        <span className="flex items-center justify-center gap-2 font-extrabold tracking-wide text-stone-950">
          <Diamond className="w-4 h-4" />
          <span>PICK FLOOR {activeSession.currentFloor + 1} OF {AURELIA_FLOORS}</span>
        </span>
      );
    }
    return (
      <span className="flex items-center justify-center gap-2.5 font-extrabold tracking-wide text-stone-950">
        <Crown className="w-4 h-4" />
        <span>PLACE BET</span>
        <span className="px-2 py-0.5 rounded-md bg-black/20 text-white font-mono text-xs tabular-nums">
          ${(parsedBet || 0).toFixed(2)}
        </span>
      </span>
    );
  };

  // Floor rows rendered top-down (Floor 9 at top -> Floor 1 at bottom)
  const floorIndicesTopDown = useMemo(
    () => Array.from({ length: AURELIA_FLOORS }, (_, i) => AURELIA_FLOORS - 1 - i),
    []
  );

  return (
    <div
      className="not-italic relative rounded-2xl border border-[#292D3B] bg-[#0D0E12] text-stone-100 p-3 sm:p-4 space-y-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-hidden"
      onPointerDown={() => aureliaAudio.unlockAndStart()}
    >
      {/* Subtle Aurelia obsidian radial ambient lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/3 w-96 h-64 rounded-full bg-[#F5C438]/[0.06] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-64 rounded-full bg-[#E56B1F]/[0.07] blur-3xl"
      />

      {/* Aurelia Header Bar */}
      <header className="relative z-[60] flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-[#252834] bg-[#13151B]/95">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Geometric Aurelia Crest */}
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F5C438] via-[#E56B1F] to-[#D92D3A] p-[1.5px] shrink-0 shadow-[0_0_16px_rgba(245,196,56,0.28)]">
            <div className="w-full h-full rounded-[6px] bg-[#12141A] flex items-center justify-center">
              <Crown className="w-4 h-4 text-[#F5C438]" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-sm tracking-wider text-white truncate">
                AURELIA TOWER
              </span>
              <span className="hidden sm:inline-flex text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F5C438]/10 border border-[#F5C438]/30 text-[#F5C438]">
                {rtpDisplay}% RTP
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-stone-400">
              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${walletBadgeMeta.border} ${walletBadgeMeta.color}`}>
                {walletBadgeMeta.label}: ${formatCryptoAmount(selectedBalance, 'USDT')}
              </span>
            </div>
          </div>
        </div>

        {/* Controls: Panel Toggles, Fix All, Audio/Music, Provably Fair */}
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => {
              aureliaAudio.playClick();
              setVisiblePanels((p) => ({ ...p, board: !p.board }));
            }}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              visiblePanels.board
                ? 'bg-[#E56B1F]/15 border-[#E56B1F]/50 text-[#F5C438]'
                : 'bg-[#1A1D26] border-[#2B2F3D] text-stone-400 hover:text-white'
            }`}
            title="Toggle Tower Board"
          >
            <Layers className="w-3.5 h-3.5 inline sm:mr-1" />
            <span className="hidden md:inline">Board</span>
          </button>

          <button
            type="button"
            onClick={() => {
              aureliaAudio.playClick();
              setVisiblePanels((p) => ({ ...p, bet: !p.bet }));
            }}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              visiblePanels.bet
                ? 'bg-[#E56B1F]/15 border-[#E56B1F]/50 text-[#F5C438]'
                : 'bg-[#1A1D26] border-[#2B2F3D] text-stone-400 hover:text-white'
            }`}
            title="Toggle Bet Panel"
          >
            <Wallet className="w-3.5 h-3.5 inline sm:mr-1" />
            <span className="hidden md:inline">Bet</span>
          </button>

          <button
            type="button"
            onClick={() => {
              aureliaAudio.playClick();
              setVisiblePanels((p) => ({ ...p, autobet: !p.autobet }));
            }}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              visiblePanels.autobet
                ? 'bg-[#E56B1F]/15 border-[#E56B1F]/50 text-[#F5C438]'
                : 'bg-[#1A1D26] border-[#2B2F3D] text-stone-400 hover:text-white'
            }`}
            title="Toggle Auto Bet Panel"
          >
            <Bot className="w-3.5 h-3.5 inline sm:mr-1" />
            <span className="hidden md:inline">Auto Bet</span>
          </button>

          <button
            type="button"
            onClick={() => {
              aureliaAudio.playClick();
              setVisiblePanels((p) => ({ ...p, stats: !p.stats }));
            }}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              visiblePanels.stats
                ? 'bg-[#E56B1F]/15 border-[#E56B1F]/50 text-[#F5C438]'
                : 'bg-[#1A1D26] border-[#2B2F3D] text-stone-400 hover:text-white'
            }`}
            title="Toggle Live Stats Panel"
          >
            <BarChart3 className="w-3.5 h-3.5 inline sm:mr-1" />
            <span className="hidden md:inline">Live Stats</span>
          </button>

          {anyFloating && (
            <button
              type="button"
              onClick={handleFixAll}
              data-testid="aurelia-fix-all"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F5C438]/15 hover:bg-[#F5C438]/25 border border-[#F5C438]/55 text-[#F5C438] text-[11px] font-bold cursor-pointer transition-colors"
              title="Fix all floating panels back to grid"
            >
              <AureliaFixAllIcon />
              <span>Fix All</span>
            </button>
          )}

          {/* Audio & Ambient Music Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                aureliaAudio.unlockAndStart();
                aureliaAudio.playClick();
                setAudioPopoverOpen((v) => !v);
              }}
              data-testid="aurelia-audio-btn"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                musicEnabled || sfxEnabled
                  ? 'bg-[#1A1D26] hover:bg-[#232733] border-[#F5C438]/35 text-[#F5C438]'
                  : 'bg-[#1A1D26] border-[#2B2F3D] text-stone-400'
              }`}
              title="Sound Effects & Ambient Music"
            >
              {sfxEnabled || musicEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span className="hidden sm:inline">Audio</span>
            </button>

            {audioPopoverOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#F5C438]/35 bg-[#15171D] p-3.5 shadow-2xl z-50 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-white border-b border-[#262936] pb-2">
                  <span>Aurelia Audio Mixer</span>
                  <button
                    type="button"
                    onClick={() => setAudioPopoverOpen(false)}
                    className="text-stone-400 hover:text-white text-[11px] cursor-pointer"
                  >
                    Done
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-stone-200">
                      <Volume2 className="w-3.5 h-3.5 text-[#F5C438]" />
                      Sound Effects
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        aureliaAudio.unlockAndStart();
                        setSfxEnabled((v) => !v);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        sfxEnabled
                          ? 'bg-[#E56B1F] text-white'
                          : 'bg-[#222531] text-stone-400'
                      }`}
                    >
                      {sfxEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={sfxVolume}
                    onChange={(e) => setSfxVolume(Number(e.target.value))}
                    className="w-full accent-[#F5C438] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-stone-200">
                      <Music className="w-3.5 h-3.5 text-[#E56B1F]" />
                      Ambient Music
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        aureliaAudio.unlockAndStart();
                        setMusicEnabled((v) => !v);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        musicEnabled
                          ? 'bg-[#F5C438] text-stone-950'
                          : 'bg-[#222531] text-stone-400'
                      }`}
                    >
                      {musicEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-full accent-[#E56B1F] cursor-pointer"
                  />
                </div>

                {soundFX.muted && (
                  <p className="text-[10px] font-mono text-rose-400">
                    Global window sound is muted in header.
                  </p>
                )}
              </div>
            )}
          </div>

          {onOpenProvablyFair && (
            <button
              type="button"
              onClick={() => {
                aureliaAudio.playClick();
                onOpenProvablyFair(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1D26] hover:bg-[#232733] border border-[#2B2F3D] text-emerald-400 text-[11px] font-semibold cursor-pointer transition-colors"
              title="Open Provably Fair Verification"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Fairness</span>
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="relative z-10 px-3.5 py-2 rounded-xl border border-[#D92D3A]/50 bg-[#D92D3A]/15 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-[11px] underline text-rose-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Dockable Grid Workspace */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left/Primary Stack: Tower Board + Bet Panel */}
        <div className="lg:col-span-7 space-y-3.5">
          {visiblePanels.board && (
            <AureliaDockablePanel
              id="board"
              title="Aurelia Tower"
              subtitle={`Floor ${activeSession ? activeSession.currentFloor : revealState ? revealState.clearedFloors.length : 0}/${AURELIA_FLOORS} · ${riskConfig.label} (${riskConfig.cols} cols)`}
              icon={<Crown className="w-4 h-4 text-[#F5C438]" />}
              isFloating={floatingPanels.board}
              zIndex={40 + panelZOrder.indexOf('board')}
              geometry={panelGeometries.board}
              minWidth={310}
              minHeight={420}
              onToggleFloat={handleToggleFloat}
              onGeometryChange={handleGeometryChange}
              onBringToFront={handleBringToFront}
              headerActions={
                activeSession && !autoRunning ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      const col = Math.floor(Math.random() * riskConfig.cols);
                      void handlePickTile(col);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E56B1F]/20 hover:bg-[#E56B1F]/35 border border-[#E56B1F]/50 text-[#F5C438] text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Auto Pick</span>
                  </button>
                ) : null
              }
            >
              <div className="p-3 sm:p-4 space-y-3">
                {/* Risk selector row inside Board top */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 bg-[#0E1015] border border-[#242834] p-1 rounded-xl">
                    {(Object.keys(AURELIA_RISK_CONFIGS) as AureliaTowerRisk[]).map((rk) => {
                      const cfg = AURELIA_RISK_CONFIGS[rk];
                      const active = (activeSession ? activeSession.risk : risk) === rk;
                      return (
                        <button
                          key={rk}
                          type="button"
                          disabled={Boolean(activeSession) || autoRunning}
                          onClick={() => {
                            aureliaAudio.playClick();
                            setRisk(rk);
                            setRevealState(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed ${
                            active
                              ? rk === 'extreme'
                                ? 'bg-[#D92D3A] text-white shadow-xs'
                                : 'bg-[#F5C438] text-stone-950 shadow-xs'
                              : 'text-stone-400 hover:text-white'
                          }`}
                        >
                          {cfg.label}
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[11px] font-mono text-stone-400">
                    {riskConfig.tagline}
                  </span>
                </div>

                {/* Result Banner */}
                {revealState && (
                  <div
                    className={`rounded-xl px-3.5 py-2 border flex items-center justify-between gap-2 text-xs font-semibold ${
                      revealState.status === 'cashed_out'
                        ? 'bg-[#F5C438]/12 border-[#F5C438]/45 text-[#F5C438]'
                        : 'bg-[#D92D3A]/15 border-[#D92D3A]/50 text-rose-200'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {revealState.status === 'cashed_out' ? (
                        <Award className="w-4 h-4 shrink-0" />
                      ) : (
                        <Flame className="w-4 h-4 shrink-0 text-[#D92D3A]" />
                      )}
                      <span>
                        {revealState.status === 'cashed_out'
                          ? `Victory! Cashed out at ${revealState.multiplier.toFixed(2)}x`
                          : `Mine triggered on Floor ${(revealState.failedFloor ?? 0) + 1}`}
                      </span>
                    </span>
                    {revealState.status === 'cashed_out' && (
                      <span className="font-mono font-bold tabular-nums">
                        +${(revealState.payout ?? 0).toFixed(2)} USDT
                      </span>
                    )}
                  </div>
                )}

                {/* 9-Floor Tower Grid */}
                <div className="space-y-1 relative">
                  {floorIndicesTopDown.map((floorIdx) => {
                    const floorMult = multiplierTable[floorIdx]?.multiplier ?? 1;
                    const isCurrentRow =
                      Boolean(activeSession) && activeSession!.currentFloor === floorIdx;
                    const isClearedRow = activeSession
                      ? floorIdx < activeSession.currentFloor
                      : revealState
                        ? floorIdx < revealState.clearedFloors.length
                        : false;
                    const pickedCol = activeSession
                      ? activeSession.clearedFloors[floorIdx]
                      : revealState
                        ? revealState.clearedFloors[floorIdx]
                        : undefined;
                    const bombsOnFloor = revealState?.floors?.[floorIdx] ?? [];
                    const isFailedRow = revealState?.failedFloor === floorIdx;

                    return (
                      <div
                        key={floorIdx}
                        className={`relative flex items-center gap-2 px-2 py-1 rounded-xl border transition-all ${
                          isCurrentRow
                            ? 'border-[#F5C438]/75 bg-[#F5C438]/[0.08] shadow-[0_0_20px_rgba(245,196,56,0.16)]'
                            : isClearedRow
                              ? 'border-[#E56B1F]/40 bg-[#E56B1F]/[0.07]'
                              : isFailedRow
                                ? 'border-[#D92D3A]/60 bg-[#D92D3A]/[0.1]'
                                : 'border-[#222531] bg-[#101218]/90'
                        }`}
                      >
                        {/* Floating multiplier gain popup */}
                        {floorFlash && floorFlash.floor === floorIdx && (
                          <div
                            key={floorFlash.key}
                            className="pointer-events-none absolute left-1/2 -top-2 z-30 px-2 py-0.5 rounded-full bg-[#F5C438] text-stone-950 font-mono font-extrabold text-[11px] shadow-lg animate-aurelia-float-up"
                          >
                            +{floorFlash.mult.toFixed(2)}x
                          </div>
                        )}

                        {/* Floor Label & Multiplier */}
                        <div className="w-16 sm:w-20 shrink-0 flex flex-col leading-tight">
                          <span className="text-[10px] font-mono text-stone-500">
                            F{floorIdx + 1}
                          </span>
                          <span
                            className={`text-xs font-mono font-bold tabular-nums ${
                              isCurrentRow || isClearedRow
                                ? 'text-[#F5C438]'
                                : 'text-stone-300'
                            }`}
                          >
                            {floorMult.toFixed(2)}x
                          </span>
                        </div>

                        {/* Interactive Columns */}
                        <div
                          className="flex-1 grid gap-1.5"
                          style={{
                            gridTemplateColumns: `repeat(${riskConfig.cols}, minmax(0, 1fr))`,
                          }}
                        >
                          {Array.from({ length: riskConfig.cols }, (_, colIdx) => {
                            const isPickedSafe = pickedCol === colIdx;
                            const isHitBomb =
                              isFailedRow && revealState?.failedCol === colIdx;
                            const isUnpickedBomb =
                              Boolean(revealState) &&
                              bombsOnFloor.includes(colIdx) &&
                              !isHitBomb;
                            const isRevealedSafe =
                              Boolean(revealState) &&
                              !bombsOnFloor.includes(colIdx) &&
                              !isPickedSafe;

                            let tileClass =
                              'bg-[#1B1E28] border-[#2C3142] text-stone-400';
                            if (isCurrentRow) {
                              tileClass =
                                'bg-[#222634] hover:bg-[#E56B1F]/25 border-[#F5C438]/55 hover:border-[#F5C438] text-[#F5C438] cursor-pointer shadow-[inset_0_1px_0_rgba(245,196,56,0.2)] active:scale-95';
                            } else if (isPickedSafe) {
                              tileClass =
                                'bg-gradient-to-br from-[#E56B1F] to-[#C85312] border-[#FF9E5E]/80 text-white shadow-[0_0_14px_rgba(229,107,31,0.45)] animate-aurelia-tile-pop';
                            } else if (isHitBomb) {
                              tileClass =
                                'bg-gradient-to-br from-[#D92D3A] to-[#991B24] border-rose-400/80 text-white shadow-[0_0_16px_rgba(217,45,58,0.5)] animate-aurelia-mine-shake';
                            } else if (isUnpickedBomb) {
                              tileClass =
                                'bg-[#241317] border-[#D92D3A]/40 text-rose-400/85';
                            } else if (isRevealedSafe) {
                              tileClass =
                                'bg-[#171A23] border-[#2A3142] text-emerald-400/70';
                            }

                            return (
                              <button
                                key={colIdx}
                                type="button"
                                disabled={!isCurrentRow || loading || autoRunning}
                                onClick={() => void handlePickTile(colIdx)}
                                data-testid={`aurelia-tile-${floorIdx}-${colIdx}`}
                                className={`relative h-8 sm:h-9 rounded-lg border flex items-center justify-center transition-all ${tileClass}`}
                                aria-label={`Floor ${floorIdx + 1} Column ${colIdx + 1}`}
                              >
                                {/* Corner Diamond Pip on selected safe tiles (matching screenshot) */}
                                {isPickedSafe && (
                                  <span className="absolute top-1 right-1 w-1.5 h-1.5 rotate-45 bg-white shadow-xs" />
                                )}

                                {isPickedSafe ? (
                                  floorIdx === AURELIA_FLOORS - 1 ? (
                                    <Crown className="w-4 h-4 text-[#F5C438]" />
                                  ) : (
                                    <Diamond className="w-4 h-4 text-white fill-white/25" />
                                  )
                                ) : isHitBomb ? (
                                  <Flame className="w-4 h-4 text-white fill-amber-300/40" />
                                ) : isUnpickedBomb ? (
                                  <Flame className="w-3.5 h-3.5 opacity-75" />
                                ) : isRevealedSafe ? (
                                  <Diamond className="w-3 h-3 opacity-45" />
                                ) : isCurrentRow ? (
                                  <span className="text-[11px] font-mono font-bold tracking-wider">
                                    {colIdx + 1}
                                  </span>
                                ) : (
                                  <span className="w-1.5 h-1.5 rounded-full bg-stone-600/50" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </AureliaDockablePanel>
          )}

          {/* Bet Panel (directly below Board when fixed, matching reference layout) */}
          {visiblePanels.bet && (
            <AureliaDockablePanel
              id="bet"
              title="Bet Panel"
              subtitle={`Active: ${walletBadgeMeta.label}`}
              icon={<Wallet className="w-4 h-4 text-[#F5C438]" />}
              isFloating={floatingPanels.bet}
              zIndex={40 + panelZOrder.indexOf('bet')}
              geometry={panelGeometries.bet}
              minWidth={300}
              minHeight={310}
              onToggleFloat={handleToggleFloat}
              onGeometryChange={handleGeometryChange}
              onBringToFront={handleBringToFront}
            >
              <div className="p-3.5 sm:p-4 space-y-3.5">
                {/* Signature Winged Gold/Crimson/Orange CTA Button */}
                <button
                  type="button"
                  disabled={
                    loading ||
                    autoRunning ||
                    (Boolean(activeSession) && activeSession!.clearedFloors.length < 1)
                  }
                  onClick={() => {
                    if (canCashout) void handleCashoutManual();
                    else if (!activeSession) void handleStartManual();
                  }}
                  data-testid="aurelia-main-cta"
                  className="group relative w-full h-12 rounded-xl overflow-hidden cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed transition-transform active:scale-[0.985] shadow-[0_8px_24px_rgba(245,196,56,0.22)]"
                >
                  {/* Main Gold Bar */}
                  <span className="absolute inset-0 bg-gradient-to-b from-[#FCE068] via-[#F5C438] to-[#D99B16]" />
                  {/* Left Crimson Wing */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-10 sm:w-12 bg-[#D92D3A]"
                    style={{ clipPath: 'polygon(0 0, 100% 0, 72% 100%, 0 100%)' }}
                  />
                  {/* Right Orange Wing */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 right-0 w-10 sm:w-12 bg-[#E56B1F]"
                    style={{ clipPath: 'polygon(28% 0, 100% 0, 100% 100%, 0 100%)' }}
                  />
                  <span className="relative z-10 flex items-center justify-center w-full h-full px-12 text-xs sm:text-sm">
                    {renderCtaContent()}
                  </span>
                </button>

                {/* Website 3-Wallet Selector (Main / Rain / Bonus) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-stone-400 font-medium">Website Wallet</span>
                    {walletType === 'rain' && user && user.rainWagerRemainingUsd > 0 && (
                      <span className="font-mono text-sky-300">
                        Rain wager left: ${user.rainWagerRemainingUsd.toFixed(2)}
                      </span>
                    )}
                    {walletType === 'bonus' && user && user.bonusWagerRemainingUsd > 0 && (
                      <span className="font-mono text-rose-300">
                        Bonus wager left: ${user.bonusWagerRemainingUsd.toFixed(2)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        {
                          id: 'main' as const,
                          label: 'Main',
                          bal: user?.balances.USDT ?? 0,
                          Icon: Wallet,
                          activeClass: 'border-[#F5C438] bg-[#F5C438]/15 text-[#F5C438]',
                        },
                        {
                          id: 'rain' as const,
                          label: 'Rain',
                          bal: user?.rainBalanceUsdt ?? 0,
                          Icon: CloudRain,
                          activeClass: 'border-sky-400 bg-sky-500/15 text-sky-300',
                        },
                        {
                          id: 'bonus' as const,
                          label: 'Bonus',
                          bal: user?.bonusBalanceUsdt ?? 0,
                          Icon: Gift,
                          activeClass: 'border-rose-400 bg-rose-500/15 text-rose-300',
                        },
                      ] as const
                    ).map((w) => {
                      const WIcon = w.Icon;
                      const isSelected = walletType === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          disabled={Boolean(activeSession) || autoRunning}
                          onClick={() => {
                            aureliaAudio.playClick();
                            setWalletType(w.id);
                          }}
                          data-testid={`aurelia-wallet-${w.id}`}
                          className={`px-2 py-1.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                            isSelected
                              ? w.activeClass
                              : 'border-[#252836] bg-[#101218] text-stone-400 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-1 text-[10px] font-bold">
                            <WIcon className="w-3 h-3 shrink-0" />
                            <span>{w.label}</span>
                          </div>
                          <div className="font-mono text-[11px] font-bold tabular-nums mt-0.5 truncate">
                            ${w.bal.toFixed(2)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bet Amount + Quick Chips + Modifiers */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-medium text-stone-400">
                      Bet Amount (USDT)
                    </span>
                    <div className="flex items-center gap-1">
                      {QUICK_BET_CHIPS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={Boolean(activeSession) || autoRunning}
                          onClick={() => {
                            aureliaAudio.playClick();
                            setBetAmountStr(amt.toFixed(2));
                          }}
                          className="px-2 py-0.5 rounded-md bg-[#1C202B] hover:bg-[#272B3A] border border-[#2D3244] text-[10px] font-mono font-semibold text-stone-200 cursor-pointer disabled:opacity-50"
                        >
                          ${amt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#F5C438] font-mono font-bold text-xs">
                        $
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        disabled={Boolean(activeSession) || autoRunning}
                        value={betAmountStr}
                        onChange={(e) => setBetAmountStr(e.target.value)}
                        className="w-full bg-[#0C0E13] border border-[#282D3C] focus:border-[#F5C438]/70 rounded-xl pl-7 pr-3 py-2 text-xs font-mono font-bold text-white focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(activeSession) || autoRunning}
                      onClick={() => adjustBet(0.5)}
                      className="px-2.5 py-2 rounded-xl bg-[#1C202B] hover:bg-[#272B3A] border border-[#2D3244] text-xs font-mono font-bold text-stone-200 cursor-pointer disabled:opacity-50"
                    >
                      ½
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(activeSession) || autoRunning}
                      onClick={() => adjustBet(2)}
                      className="px-2.5 py-2 rounded-xl bg-[#1C202B] hover:bg-[#272B3A] border border-[#2D3244] text-xs font-mono font-bold text-stone-200 cursor-pointer disabled:opacity-50"
                    >
                      2×
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(activeSession) || autoRunning}
                      onClick={() => {
                        aureliaAudio.playClick();
                        setBetAmountStr(Math.max(0.01, selectedBalance).toFixed(2));
                      }}
                      className="px-2.5 py-2 rounded-xl bg-[#1C202B] hover:bg-[#272B3A] border border-[#2D3244] text-xs font-bold text-[#F5C438] cursor-pointer disabled:opacity-50"
                    >
                      Max
                    </button>
                  </div>
                </div>

                {/* Risk Level Footer Segmented Selector */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-stone-400 font-medium">Risk Level</span>
                    <span className="font-mono text-[#F5C438]">
                      Max {multiplierTable[AURELIA_FLOORS - 1]?.multiplier.toFixed(2)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 bg-[#0C0E13] border border-[#252835] p-1 rounded-xl">
                    {(Object.keys(AURELIA_RISK_CONFIGS) as AureliaTowerRisk[]).map((rk) => {
                      const active = (activeSession ? activeSession.risk : risk) === rk;
                      return (
                        <button
                          key={rk}
                          type="button"
                          disabled={Boolean(activeSession) || autoRunning}
                          onClick={() => {
                            aureliaAudio.playClick();
                            setRisk(rk);
                            setRevealState(null);
                          }}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer disabled:cursor-not-allowed ${
                            active
                              ? rk === 'extreme'
                                ? 'bg-[#D92D3A] text-white'
                                : 'bg-[#E56B1F] text-white'
                              : 'text-stone-400 hover:text-white'
                          }`}
                        >
                          {AURELIA_RISK_CONFIGS[rk].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </AureliaDockablePanel>
          )}
        </div>

        {/* Right/Secondary Stack: Auto Bet + Live Stats */}
        <div className="lg:col-span-5 space-y-3.5">
          {visiblePanels.autobet && (
            <AureliaDockablePanel
              id="autobet"
              title="Auto Bet"
              subtitle={autoRunning ? `Running · ${autoRoundsDone} rounds` : 'Server-verified climb'}
              icon={<Bot className="w-4 h-4 text-[#E56B1F]" />}
              isFloating={floatingPanels.autobet}
              zIndex={40 + panelZOrder.indexOf('autobet')}
              geometry={panelGeometries.autobet}
              minWidth={300}
              minHeight={360}
              onToggleFloat={handleToggleFloat}
              onGeometryChange={handleGeometryChange}
              onBringToFront={handleBringToFront}
            >
              <div className="p-3.5 space-y-3 text-xs">
                {/* Rounds Limit */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span>Rounds</span>
                    <span className="font-mono text-stone-300">
                      {autoConfig.roundsLimit === 0 ? 'Infinite' : `${autoConfig.roundsLimit} rounds`}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {[0, 10, 25, 50, 100].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        disabled={autoRunning}
                        onClick={() => {
                          aureliaAudio.playClick();
                          setAutoConfig((c) => ({ ...c, roundsLimit: cnt }));
                        }}
                        className={`py-1.5 rounded-lg border font-mono text-[11px] font-bold cursor-pointer ${
                          autoConfig.roundsLimit === cnt
                            ? 'border-[#F5C438] bg-[#F5C438]/15 text-[#F5C438]'
                            : 'border-[#252836] bg-[#101218] text-stone-400 hover:text-white'
                        }`}
                      >
                        {cnt === 0 ? '∞' : cnt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Target Floor */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-stone-400">
                    <span>Target Cashout Floor</span>
                    <span className="font-mono text-[#F5C438] font-bold">
                      F{autoConfig.targetFloor} ·{' '}
                      {getAureliaFloorMultiplier(risk, autoConfig.targetFloor, houseEdge).toFixed(2)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-9 gap-1">
                    {Array.from({ length: AURELIA_FLOORS }, (_, idx) => idx + 1).map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        disabled={autoRunning}
                        onClick={() => {
                          aureliaAudio.playClick();
                          setAutoConfig((c) => ({ ...c, targetFloor: fl }));
                        }}
                        className={`py-1 rounded-md border font-mono text-[10px] font-bold cursor-pointer ${
                          autoConfig.targetFloor === fl
                            ? 'border-[#E56B1F] bg-[#E56B1F] text-white'
                            : 'border-[#252836] bg-[#101218] text-stone-400 hover:text-white'
                        }`}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tile Pick Strategy */}
                <div className="space-y-1">
                  <span className="text-[11px] text-stone-400 block">Tile Strategy</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'random', label: 'Random' },
                        { id: 'fixed', label: 'Fixed Col' },
                        { id: 'zigzag', label: 'Zigzag' },
                      ] as { id: AutoBetStrategy; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={autoRunning}
                        onClick={() => {
                          aureliaAudio.playClick();
                          setAutoConfig((c) => ({ ...c, strategy: st.id }));
                        }}
                        className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          autoConfig.strategy === st.id
                            ? 'border-[#F5C438]/70 bg-[#F5C438]/15 text-[#F5C438]'
                            : 'border-[#252836] bg-[#101218] text-stone-400 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  {autoConfig.strategy === 'fixed' && (
                    <div className="flex items-center gap-1 pt-1">
                      <span className="text-[10px] text-stone-400 mr-1">Column:</span>
                      {Array.from({ length: riskConfig.cols }, (_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={autoRunning}
                          onClick={() => setAutoConfig((c) => ({ ...c, fixedCol: idx }))}
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer ${
                            autoConfig.fixedCol === idx
                              ? 'border-[#E56B1F] bg-[#E56B1F]/25 text-white'
                              : 'border-[#252836] bg-[#101218] text-stone-400'
                          }`}
                        >
                          Col {idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* On Win / On Loss Progression */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1 p-2 rounded-xl bg-[#0E1015] border border-[#232634]">
                    <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                      On Win
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={autoRunning}
                        onClick={() => setAutoConfig((c) => ({ ...c, onWinMode: 'reset' }))}
                        className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          autoConfig.onWinMode === 'reset'
                            ? 'bg-[#252936] text-white'
                            : 'text-stone-500'
                        }`}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={autoRunning}
                        onClick={() => setAutoConfig((c) => ({ ...c, onWinMode: 'increase' }))}
                        className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          autoConfig.onWinMode === 'increase'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'text-stone-500'
                        }`}
                      >
                        + %
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      disabled={autoRunning || autoConfig.onWinMode === 'reset'}
                      value={autoConfig.onWinIncreasePct}
                      onChange={(e) =>
                        setAutoConfig((c) => ({
                          ...c,
                          onWinIncreasePct: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full bg-[#151821] border border-[#272B3A] rounded px-2 py-1 text-[11px] font-mono text-white disabled:opacity-40"
                    />
                  </div>

                  <div className="space-y-1 p-2 rounded-xl bg-[#0E1015] border border-[#232634]">
                    <div className="text-[10px] font-bold text-rose-400 uppercase tracking-wider">
                      On Loss
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={autoRunning}
                        onClick={() => setAutoConfig((c) => ({ ...c, onLossMode: 'reset' }))}
                        className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          autoConfig.onLossMode === 'reset'
                            ? 'bg-[#252936] text-white'
                            : 'text-stone-500'
                        }`}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={autoRunning}
                        onClick={() => setAutoConfig((c) => ({ ...c, onLossMode: 'increase' }))}
                        className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          autoConfig.onLossMode === 'increase'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'text-stone-500'
                        }`}
                      >
                        + %
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      disabled={autoRunning || autoConfig.onLossMode === 'reset'}
                      value={autoConfig.onLossIncreasePct}
                      onChange={(e) =>
                        setAutoConfig((c) => ({
                          ...c,
                          onLossIncreasePct: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full bg-[#151821] border border-[#272B3A] rounded px-2 py-1 text-[11px] font-mono text-white disabled:opacity-40"
                    />
                  </div>
                </div>

                {/* Stop Conditions */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-stone-400 mb-1">
                      Stop on Profit ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      disabled={autoRunning}
                      value={autoConfig.stopOnProfit}
                      onChange={(e) =>
                        setAutoConfig((c) => ({
                          ...c,
                          stopOnProfit: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      placeholder="0 = off"
                      className="w-full bg-[#0E1015] border border-[#252836] rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-stone-400 mb-1">
                      Stop on Loss ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      disabled={autoRunning}
                      value={autoConfig.stopOnLoss}
                      onChange={(e) =>
                        setAutoConfig((c) => ({
                          ...c,
                          stopOnLoss: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      placeholder="0 = off"
                      className="w-full bg-[#0E1015] border border-[#252836] rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white"
                    />
                  </div>
                </div>

                {autoStatusMsg && (
                  <div className="text-[11px] font-mono text-[#F5C438] bg-[#F5C438]/10 border border-[#F5C438]/30 rounded-lg px-2.5 py-1.5">
                    {autoStatusMsg}
                  </div>
                )}

                <button
                  type="button"
                  disabled={Boolean(activeSession) && !autoRunning}
                  onClick={() => {
                    if (autoRunning) handleStopAutoBet();
                    else void handleStartAutoBet();
                  }}
                  data-testid="aurelia-autobet-toggle"
                  className={`w-full py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${
                    autoRunning
                      ? 'bg-[#D92D3A] hover:bg-rose-600 text-white shadow-[0_6px_18px_rgba(217,45,58,0.35)]'
                      : 'bg-gradient-to-r from-[#E56B1F] to-[#F5C438] hover:brightness-105 text-stone-950 shadow-[0_6px_18px_rgba(229,107,31,0.3)]'
                  }`}
                >
                  {autoRunning ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>STOP AUTO BET</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>START AUTO BET</span>
                    </>
                  )}
                </button>
              </div>
            </AureliaDockablePanel>
          )}

          {visiblePanels.stats && (
            <AureliaDockablePanel
              id="stats"
              title="Live Stats"
              subtitle={`${roundHistory.length} rounds this session`}
              icon={<Activity className="w-4 h-4 text-[#F5C438]" />}
              isFloating={floatingPanels.stats}
              zIndex={40 + panelZOrder.indexOf('stats')}
              geometry={panelGeometries.stats}
              minWidth={300}
              minHeight={320}
              onToggleFloat={handleToggleFloat}
              onGeometryChange={handleGeometryChange}
              onBringToFront={handleBringToFront}
              headerActions={
                roundHistory.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      aureliaAudio.playClick();
                      setRoundHistory([]);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1D2029] hover:bg-[#262A36] border border-[#2E3242] text-[10px] font-semibold text-stone-300 cursor-pointer"
                    title="Clear session stats"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                ) : null
              }
            >
              <div className="p-3.5 space-y-3">
                {/* KPI Cards */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[#0E1015] border border-[#232634] p-2.5">
                    <div className="text-[10px] text-stone-400">Net Profit</div>
                    <div
                      className={`text-sm font-mono font-extrabold tabular-nums mt-0.5 ${
                        liveStats.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {liveStats.profit >= 0 ? '+' : '-'}${Math.abs(liveStats.profit).toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0E1015] border border-[#232634] p-2.5">
                    <div className="text-[10px] text-stone-400">Wagered</div>
                    <div className="text-sm font-mono font-extrabold tabular-nums text-white mt-0.5">
                      ${liveStats.wagered.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0E1015] border border-[#232634] p-2.5">
                    <div className="text-[10px] text-stone-400">Win Rate</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-stone-200 mt-0.5">
                      {liveStats.winRate.toFixed(0)}%{' '}
                      <span className="text-stone-500">
                        ({liveStats.wins}W/{liveStats.losses}L)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0E1015] border border-[#232634] p-2.5">
                    <div className="text-[10px] text-stone-400">Best Multiplier</div>
                    <div className="text-xs font-mono font-bold tabular-nums text-[#F5C438] mt-0.5">
                      {liveStats.bestMult.toFixed(2)}x
                    </div>
                  </div>
                </div>

                {/* SVG Profit Trajectory Sparkline */}
                <div className="rounded-xl bg-[#0C0E13] border border-[#232634] p-2.5">
                  <div className="flex items-center justify-between text-[10px] text-stone-400 mb-1.5">
                    <span>Profit Trajectory</span>
                    <span className="font-mono text-stone-500">
                      {liveStats.curve.length - 1} pts
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 320 84"
                    className="w-full h-20 overflow-visible"
                    aria-label="Session profit trajectory chart"
                  >
                    <defs>
                      <linearGradient id="aureliaProfitGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="0%"
                          stopColor={liveStats.profit >= 0 ? '#F5C438' : '#D92D3A'}
                          stopOpacity="0.36"
                        />
                        <stop
                          offset="100%"
                          stopColor={liveStats.profit >= 0 ? '#F5C438' : '#D92D3A'}
                          stopOpacity="0"
                        />
                      </linearGradient>
                    </defs>
                    <line
                      x1="0"
                      y1={sparkline.zeroY}
                      x2="320"
                      y2={sparkline.zeroY}
                      stroke="#33384A"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    {sparkline.area && (
                      <path d={sparkline.area} fill="url(#aureliaProfitGrad)" />
                    )}
                    <path
                      d={sparkline.line}
                      fill="none"
                      stroke={liveStats.profit >= 0 ? '#F5C438' : '#D92D3A'}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                {/* Recent Session Rounds */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                    Recent Climbs
                  </div>
                  {roundHistory.length === 0 ? (
                    <div className="rounded-xl bg-[#0E1015] border border-[#222531] px-3 py-4 text-center text-[11px] text-stone-500">
                      Place a bet or run Auto Bet to track live tower performance.
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                      {roundHistory.slice(0, 15).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0E1015] border border-[#222531] text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase font-bold ${
                                r.won
                                  ? 'bg-[#F5C438]/15 text-[#F5C438]'
                                  : 'bg-[#D92D3A]/20 text-rose-300'
                              }`}
                            >
                              {r.risk} · F{r.floorsCleared}
                            </span>
                            <span className="font-mono text-stone-300 tabular-nums">
                              {r.won ? `${r.multiplier.toFixed(2)}x` : '0.00x'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                r.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {r.profit >= 0 ? '+' : '-'}${Math.abs(r.profit).toFixed(2)}
                            </span>
                            {r.betRecord && onOpenProvablyFair && (
                              <button
                                type="button"
                                onClick={() => onOpenProvablyFair(r.betRecord)}
                                className="text-[10px] font-mono text-[#F5C438] hover:underline cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </AureliaDockablePanel>
          )}
        </div>
      </div>
    </div>
  );
}
