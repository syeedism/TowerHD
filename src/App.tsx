import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { AutoBetPanel } from './components/AutoBetPanel';
import { BalanceModal } from './components/BalanceModal';
import { BetPanel } from './components/BetPanel';
import { DockablePanel } from './components/DockablePanel';
import { HeaderBar } from './components/HeaderBar';
import { LiveStatsPanel } from './components/LiveStatsPanel';
import { ProvablyFairModal } from './components/ProvablyFairModal';
import { TowerBoard } from './components/TowerBoard';
import {
  RISK_CONFIGS,
  TOTAL_FLOORS,
  computeNextAutoBetAmount,
  generateFullBoardMines,
  generateRandomHex,
  getFloorMultiplier,
  isTileMine,
  pickAutoTileForFloor,
  sha256Hex,
  shouldStopAutoBet,
} from './game/towerEngine';
import type {
  AudioSettings,
  AutoBetConfig,
  PanelId,
  PanelLayoutState,
  ProvablyFairSeeds,
  RiskLevel,
  RoundHistoryItem,
  RoundStatus,
  SessionStats,
} from './types/game';

const STORAGE_KEYS = {
  balance: 'aurelia_tower_balance_v1',
  layout: 'aurelia_tower_layout_v1',
  stats: 'aurelia_tower_stats_v1',
  history: 'aurelia_tower_history_v1',
  audio: 'aurelia_tower_audio_v1',
  seeds: 'aurelia_tower_seeds_v1',
};

const DEFAULT_BALANCE = 2500;

const DEFAULT_LAYOUT: PanelLayoutState = {
  floating: { board: false, bet: false, auto: false, stats: false },
  visible: { board: true, bet: true, auto: true, stats: true },
  positions: {
    board: { x: 40, y: 84, width: 480, zIndex: 31 },
    bet: { x: 540, y: 84, width: 370, zIndex: 32 },
    auto: { x: 540, y: 420, width: 370, zIndex: 33 },
    stats: { x: 930, y: 84, width: 360, zIndex: 34 },
  },
};

const DEFAULT_STATS: SessionStats = {
  totalBets: 0,
  wins: 0,
  losses: 0,
  wagered: 0,
  netProfit: 0,
  bestMultiplier: 0,
  bestPayout: 0,
  profitHistory: [0],
};

const DEFAULT_AUTO_CONFIG: AutoBetConfig = {
  enabled: false,
  totalRounds: 10,
  targetFloor: 3,
  tileStrategy: 'random',
  fixedCol: 0,
  patternCols: [0, 1, 0, 1, 0, 1, 0, 1, 0],
  onWinMode: 'reset',
  onWinPercent: 0,
  onLossMode: 'reset',
  onLossPercent: 50,
  stopOnProfit: 0,
  stopOnLoss: 0,
};

const DEFAULT_AUDIO: AudioSettings = {
  muted: false,
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.32,
  sfxVolume: 0.65,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function loadArrayJson<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

interface ActiveRoundSnapshot {
  betAmount: number;
  risk: RiskLevel;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  mineMap: number[][];
}

export default function App() {
  const [balance, setBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.balance);
      if (saved !== null) {
        const parsed = parseFloat(saved);
        if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_BALANCE;
  });

  const [risk, setRisk] = useState<RiskLevel>('medium');
  const [betAmount, setBetAmount] = useState<number>(1.25);

  const [status, setStatus] = useState<RoundStatus>('idle');
  const [currentFloor, setCurrentFloor] = useState<number>(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [mineMap, setMineMap] = useState<number[][]>([]);
  const [lastClearedFloor, setLastClearedFloor] = useState<number | null>(null);
  const activeRoundRef = useRef<ActiveRoundSnapshot | null>(null);

  const [layout, setLayout] = useState<PanelLayoutState>(() => {
    const loaded = loadJson<PanelLayoutState>(STORAGE_KEYS.layout, DEFAULT_LAYOUT);
    return {
      floating: { ...DEFAULT_LAYOUT.floating, ...loaded.floating },
      visible: { ...DEFAULT_LAYOUT.visible, ...loaded.visible },
      positions: { ...DEFAULT_LAYOUT.positions, ...loaded.positions },
    };
  });

  const [stats, setStats] = useState<SessionStats>(() =>
    loadJson<SessionStats>(STORAGE_KEYS.stats, DEFAULT_STATS)
  );

  const [history, setHistory] = useState<RoundHistoryItem[]>(() =>
    loadArrayJson<RoundHistoryItem>(STORAGE_KEYS.history, [])
  );

  const [audio, setAudio] = useState<AudioSettings>(() =>
    loadJson<AudioSettings>(STORAGE_KEYS.audio, DEFAULT_AUDIO)
  );

  const [seeds, setSeeds] = useState<ProvablyFairSeeds>(() => {
    const saved = loadJson<ProvablyFairSeeds>(STORAGE_KEYS.seeds, {
      serverSeed: '',
      serverSeedHash: '',
      clientSeed: 'aurelia-tower-seed',
      nonce: 1,
    });
    return saved;
  });

  const [autoConfig, setAutoConfig] = useState<AutoBetConfig>(DEFAULT_AUTO_CONFIG);
  const [autoBetActive, setAutoBetActive] = useState(false);
  const [autoRoundsDone, setAutoRoundsDone] = useState(0);
  const [autoProfit, setAutoProfit] = useState(0);
  const [autoStatusMsg, setAutoStatusMsg] = useState<string | null>(null);

  const [pfModalOpen, setPfModalOpen] = useState(false);
  const [pfVerifyItem, setPfVerifyItem] = useState<RoundHistoryItem | null>(null);
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);

  const zCounterRef = useRef<number>(40);
  const autoCancelRef = useRef<boolean>(false);
  const autoTimerRef = useRef<number | null>(null);
  const clearPopTimerRef = useRef<number | null>(null);
  const balanceRef = useRef<number>(balance);
  const seedsRef = useRef<ProvablyFairSeeds>(seeds);

  useEffect(() => {
    balanceRef.current = balance;
    try {
      localStorage.setItem(STORAGE_KEYS.balance, String(balance));
    } catch {
      // ignore
    }
  }, [balance]);

  useEffect(() => {
    seedsRef.current = seeds;
    if (seeds.serverSeed) {
      try {
        localStorage.setItem(STORAGE_KEYS.seeds, JSON.stringify(seeds));
      } catch {
        // ignore
      }
    }
  }, [seeds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.layout, JSON.stringify(layout));
    } catch {
      // ignore
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(stats));
    } catch {
      // ignore
    }
  }, [stats]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history.slice(0, 50)));
    } catch {
      // ignore
    }
  }, [history]);

  useEffect(() => {
    soundEngine.updateSettings(audio);
    try {
      localStorage.setItem(STORAGE_KEYS.audio, JSON.stringify(audio));
    } catch {
      // ignore
    }
  }, [audio]);

  useEffect(() => {
    document.body.dataset.state = status;
  }, [status]);

  // Initialize cryptographic server seed on first run
  useEffect(() => {
    if (!seeds.serverSeed || !seeds.serverSeedHash) {
      const init = async () => {
        const s = generateRandomHex(32);
        const h = await sha256Hex(s);
        setSeeds((prev) => ({
          ...prev,
          serverSeed: s,
          serverSeedHash: h,
        }));
      };
      void init();
    }
  }, [seeds.serverSeed, seeds.serverSeedHash]);

  // Unlock Web Audio music on first user gesture
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlockAndStartMusic();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Clamp floating positions on viewport resize
  useEffect(() => {
    const handleResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setLayout((prev) => {
        const nextPositions = { ...prev.positions };
        let changed = false;
        (Object.keys(nextPositions) as PanelId[]).forEach((pid) => {
          const p = nextPositions[pid];
          const w = Math.min(p.width ?? 360, vw - 16);
          const maxX = Math.max(8, vw - w - 8);
          const maxY = Math.max(60, vh - 90);
          const cx = Math.min(Math.max(8, p.x), maxX);
          const cy = Math.min(Math.max(60, p.y), maxY);
          if (cx !== p.x || cy !== p.y) {
            nextPositions[pid] = { ...p, x: cx, y: cy };
            changed = true;
          }
        });
        return changed ? { ...prev, positions: nextPositions } : prev;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      autoCancelRef.current = true;
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
      if (clearPopTimerRef.current !== null) window.clearTimeout(clearPopTimerRef.current);
      soundEngine.stopMusicLoop();
    };
  }, []);

  const recordOutcome = useCallback(
    (
      round: ActiveRoundSnapshot,
      floorsCleared: number,
      finalPicks: number[],
      won: boolean,
      multiplier: number
    ) => {
      const payout = won ? Math.round(round.betAmount * multiplier * 100) / 100 : 0;
      const profit = Math.round((payout - round.betAmount) * 100) / 100;

      if (payout > 0) {
        setBalance((prev) => Math.round((prev + payout) * 100) / 100);
      }

      const item: RoundHistoryItem = {
        id: `${round.nonce}-${Date.now()}`,
        timestamp: Date.now(),
        risk: round.risk,
        betAmount: round.betAmount,
        floorsCleared,
        totalFloors: TOTAL_FLOORS,
        multiplier,
        payout,
        profit,
        won,
        serverSeedHash: round.serverSeedHash,
        serverSeed: round.serverSeed,
        clientSeed: round.clientSeed,
        nonce: round.nonce,
        mineMap: round.mineMap,
        picks: finalPicks,
      };

      setHistory((prev) => [item, ...prev].slice(0, 50));
      setStats((prev) => {
        const nextNet = Math.round((prev.netProfit + profit) * 100) / 100;
        const nextCurve = [...prev.profitHistory, nextNet].slice(-100);
        return {
          totalBets: prev.totalBets + 1,
          wins: prev.wins + (won ? 1 : 0),
          losses: prev.losses + (won ? 0 : 1),
          wagered: Math.round((prev.wagered + round.betAmount) * 100) / 100,
          netProfit: nextNet,
          bestMultiplier: won ? Math.max(prev.bestMultiplier, multiplier) : prev.bestMultiplier,
          bestPayout: won ? Math.max(prev.bestPayout, payout) : prev.bestPayout,
          profitHistory: nextCurve,
        };
      });

      return profit;
    },
    []
  );

  const prepareRoundSnapshot = useCallback(
    async (wager: number, roundRisk: RiskLevel): Promise<ActiveRoundSnapshot> => {
      let currentSeeds = seedsRef.current;
      if (!currentSeeds.serverSeed || !currentSeeds.serverSeedHash) {
        const s = generateRandomHex(32);
        const h = await sha256Hex(s);
        currentSeeds = { ...currentSeeds, serverSeed: s, serverSeedHash: h };
      }

      const roundNonce = currentSeeds.nonce;
      const generatedMines = await generateFullBoardMines(
        currentSeeds.serverSeed,
        currentSeeds.clientSeed,
        roundNonce,
        roundRisk
      );

      setSeeds({
        ...currentSeeds,
        nonce: roundNonce + 1,
      });

      return {
        betAmount: wager,
        risk: roundRisk,
        serverSeed: currentSeeds.serverSeed,
        serverSeedHash: currentSeeds.serverSeedHash,
        clientSeed: currentSeeds.clientSeed,
        nonce: roundNonce,
        mineMap: generatedMines,
      };
    },
    []
  );

  const handlePlaceBet = useCallback(async () => {
    if (status === 'playing' || autoBetActive) return;
    if (betAmount <= 0 || betAmount > balanceRef.current) return;

    soundEngine.playBetPlace();
    setBalance((prev) => Math.round((prev - betAmount) * 100) / 100);
    setPicks([]);
    setMineMap([]);
    setCurrentFloor(0);
    setLastClearedFloor(null);

    const snapshot = await prepareRoundSnapshot(betAmount, risk);
    activeRoundRef.current = snapshot;
    setStatus('playing');
  }, [status, autoBetActive, betAmount, risk, prepareRoundSnapshot]);

  const handleCashOut = useCallback(() => {
    const round = activeRoundRef.current;
    if (status !== 'playing' || !round || picks.length === 0) return;

    const mult = getFloorMultiplier(round.risk, picks.length);
    soundEngine.playCashOut();
    setMineMap(round.mineMap);
    setStatus('won');
    recordOutcome(round, picks.length, picks, true, mult);
    activeRoundRef.current = null;
  }, [status, picks, recordOutcome]);

  const handlePickTile = useCallback(
    (floorIndex: number, tileIndex: number) => {
      const round = activeRoundRef.current;
      if (status !== 'playing' || !round || floorIndex !== currentFloor) return;

      const nextPicks = [...picks, tileIndex];
      const hitMine = isTileMine(round.mineMap, floorIndex, tileIndex);

      if (hitMine) {
        soundEngine.playMineHit();
        setPicks(nextPicks);
        setMineMap(round.mineMap);
        setStatus('lost');
        recordOutcome(round, floorIndex + 1, nextPicks, false, 0);
        activeRoundRef.current = null;
        return;
      }

      // Safe climb!
      const clearedFloors = floorIndex + 1;
      const mult = getFloorMultiplier(round.risk, clearedFloors);
      setPicks(nextPicks);
      setLastClearedFloor(floorIndex);
      if (clearPopTimerRef.current !== null) {
        window.clearTimeout(clearPopTimerRef.current);
      }
      clearPopTimerRef.current = window.setTimeout(() => {
        setLastClearedFloor(null);
      }, 900);

      if (clearedFloors >= TOTAL_FLOORS) {
        soundEngine.playSummitWin();
        setMineMap(round.mineMap);
        setStatus('won');
        recordOutcome(round, clearedFloors, nextPicks, true, mult);
        activeRoundRef.current = null;
      } else {
        soundEngine.playClimbSafe(floorIndex);
        setCurrentFloor(clearedFloors);
      }
    },
    [status, currentFloor, picks, recordOutcome]
  );

  const handleRandomPick = useCallback(() => {
    if (status !== 'playing') return;
    const cols = RISK_CONFIGS[risk].tilesPerRow;
    const randomCol = Math.floor(Math.random() * cols);
    handlePickTile(currentFloor, randomCol);
  }, [status, risk, currentFloor, handlePickTile]);

  // Keyboard shortcuts for fast gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (pfModalOpen || balanceModalOpen) return;

      if (status === 'playing' && !autoBetActive) {
        const num = Number(e.key);
        const cols = RISK_CONFIGS[risk].tilesPerRow;
        if (num >= 1 && num <= cols) {
          e.preventDefault();
          handlePickTile(currentFloor, num - 1);
          return;
        }
        if (e.code === 'Space' && picks.length > 0) {
          e.preventDefault();
          handleCashOut();
        }
      } else if (e.code === 'Space' && !autoBetActive) {
        e.preventDefault();
        void handlePlaceBet();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    status,
    autoBetActive,
    risk,
    currentFloor,
    picks.length,
    pfModalOpen,
    balanceModalOpen,
    handlePickTile,
    handleCashOut,
    handlePlaceBet,
  ]);

  // Auto Bet Loop Engine
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      autoTimerRef.current = window.setTimeout(resolve, ms);
    });

  const handleStartAutoBet = async () => {
    if (autoBetActive || status === 'playing') return;
    if (betAmount <= 0 || betAmount > balanceRef.current) return;

    autoCancelRef.current = false;
    setAutoBetActive(true);
    setAutoRoundsDone(0);
    setAutoProfit(0);
    setAutoStatusMsg(null);

    const baseBet = betAmount;
    let currentAutoBet = betAmount;
    let completed = 0;
    let sessionAutoNet = 0;

    while (!autoCancelRef.current) {
      const stopCheckBefore = shouldStopAutoBet(
        sessionAutoNet,
        completed,
        autoConfig,
        currentAutoBet,
        balanceRef.current
      );
      if (stopCheckBefore.stop) {
        setAutoStatusMsg(stopCheckBefore.reason ?? 'Stopped');
        break;
      }

      soundEngine.playBetPlace();
      setBetAmount(currentAutoBet);
      setBalance((prev) => Math.round((prev - currentAutoBet) * 100) / 100);
      setPicks([]);
      setMineMap([]);
      setCurrentFloor(0);
      setLastClearedFloor(null);

      const snapshot = await prepareRoundSnapshot(currentAutoBet, risk);
      if (autoCancelRef.current) break;
      activeRoundRef.current = snapshot;
      setStatus('playing');

      let roundPicks: number[] = [];
      let roundWon = false;
      let hitMine = false;

      for (let f = 0; f < autoConfig.targetFloor; f++) {
        await sleep(230);
        if (autoCancelRef.current) break;

        const chosenCol = pickAutoTileForFloor(f, risk, autoConfig);
        roundPicks = [...roundPicks, chosenCol];
        setPicks(roundPicks);

        if (isTileMine(snapshot.mineMap, f, chosenCol)) {
          soundEngine.playMineHit();
          setMineMap(snapshot.mineMap);
          setStatus('lost');
          hitMine = true;
          const profitDelta = recordOutcome(snapshot, f + 1, roundPicks, false, 0);
          sessionAutoNet = Math.round((sessionAutoNet + profitDelta) * 100) / 100;
          break;
        } else {
          setLastClearedFloor(f);
          if (f + 1 === autoConfig.targetFloor) {
            const mult = getFloorMultiplier(risk, f + 1);
            if (f + 1 >= TOTAL_FLOORS) {
              soundEngine.playSummitWin();
            } else {
              soundEngine.playCashOut();
            }
            setMineMap(snapshot.mineMap);
            setStatus('won');
            roundWon = true;
            const profitDelta = recordOutcome(snapshot, f + 1, roundPicks, true, mult);
            sessionAutoNet = Math.round((sessionAutoNet + profitDelta) * 100) / 100;
          } else {
            soundEngine.playClimbSafe(f);
            setCurrentFloor(f + 1);
          }
        }
      }

      activeRoundRef.current = null;
      if (autoCancelRef.current) {
        if (!hitMine && !roundWon && roundPicks.length > 0) {
          // If stopped mid-climb before target floor, settle safely
          const mult = getFloorMultiplier(risk, roundPicks.length);
          setMineMap(snapshot.mineMap);
          setStatus('won');
          recordOutcome(snapshot, roundPicks.length, roundPicks, true, mult);
        }
        setAutoStatusMsg('Stopped by user');
        break;
      }

      completed += 1;
      setAutoRoundsDone(completed);
      setAutoProfit(sessionAutoNet);

      const nextWager = computeNextAutoBetAmount(
        baseBet,
        currentAutoBet,
        roundWon,
        autoConfig,
        balanceRef.current
      );
      currentAutoBet = nextWager;

      const stopCheckAfter = shouldStopAutoBet(
        sessionAutoNet,
        completed,
        autoConfig,
        currentAutoBet,
        balanceRef.current
      );
      if (stopCheckAfter.stop) {
        setAutoStatusMsg(stopCheckAfter.reason ?? 'Completed');
        break;
      }

      await sleep(360);
    }

    setAutoBetActive(false);
  };

  const handleStopAutoBet = () => {
    autoCancelRef.current = true;
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setAutoBetActive(false);
    setAutoStatusMsg('Stopped by user');
  };

  // Float / Fix & Dragging / Resizing Handlers
  const handleToggleFloat = useCallback((id: PanelId) => {
    soundEngine.playPanelToggle();
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;

    setLayout((prev) => {
      const willFloat = !prev.floating[id];
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
      const curPos = prev.positions[id];
      const defaultW = curPos.width ?? (id === 'board' ? 480 : 370);
      const clampedX = Math.min(Math.max(12, curPos.x), Math.max(12, vw - defaultW - 16));
      const clampedY = Math.min(Math.max(68, curPos.y), Math.max(68, vh - 260));

      return {
        ...prev,
        floating: { ...prev.floating, [id]: willFloat },
        positions: {
          ...prev.positions,
          [id]: {
            ...curPos,
            x: clampedX,
            y: clampedY,
            zIndex: nextZ,
          },
        },
      };
    });
  }, []);

  const handleUpdateGeometry = useCallback(
    (id: PanelId, geom: { x: number; y: number; width?: number; height?: number }) => {
      setLayout((prev) => ({
        ...prev,
        positions: {
          ...prev.positions,
          [id]: {
            ...prev.positions[id],
            x: geom.x,
            y: geom.y,
            width: geom.width ?? prev.positions[id].width,
            height: geom.height ?? prev.positions[id].height,
          },
        },
      }));
    },
    []
  );

  const handleFocusPanel = useCallback((id: PanelId) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setLayout((prev) => {
      if (prev.positions[id].zIndex === nextZ) return prev;
      return {
        ...prev,
        positions: {
          ...prev.positions,
          [id]: { ...prev.positions[id], zIndex: nextZ },
        },
      };
    });
  }, []);

  const handleTogglePanelVisible = useCallback((id: PanelId) => {
    soundEngine.playClick();
    setLayout((prev) => ({
      ...prev,
      visible: { ...prev.visible, [id]: !prev.visible[id] },
    }));
  }, []);

  const handleFixAll = useCallback(() => {
    soundEngine.playPanelToggle();
    setLayout((prev) => ({
      ...prev,
      floating: { board: false, bet: false, auto: false, stats: false },
      visible: { board: true, bet: true, auto: true, stats: true },
    }));
  }, []);

  const handleChangeRisk = useCallback(
    (nextRisk: RiskLevel) => {
      if (status === 'playing' || autoBetActive) return;
      soundEngine.playClick();
      setRisk(nextRisk);
      setPicks([]);
      setMineMap([]);
      setStatus('idle');
    },
    [status, autoBetActive]
  );

  const handleRotateServerSeed = async () => {
    if (status === 'playing' || autoBetActive) return;
    const nextServerSeed = generateRandomHex(32);
    const nextHash = await sha256Hex(nextServerSeed);
    setSeeds((prev) => ({
      ...prev,
      previousServerSeed: prev.serverSeed,
      previousServerSeedHash: prev.serverSeedHash,
      serverSeed: nextServerSeed,
      serverSeedHash: nextHash,
      nonce: 1,
    }));
  };

  const currentMultiplier =
    picks.length > 0 ? getFloorMultiplier(risk, picks.length) : 1;
  const nextMultiplier = getFloorMultiplier(
    risk,
    Math.min(TOTAL_FLOORS, picks.length + 1)
  );

  const showDockedBoard = layout.visible.board && !layout.floating.board;
  const showDockedBet = layout.visible.bet && !layout.floating.bet;
  const showDockedAuto = layout.visible.auto && !layout.floating.auto;
  const showDockedStats = layout.visible.stats && !layout.floating.stats;

  const hasMiddleCol = showDockedBet || showDockedAuto;
  const anyVisible =
    layout.visible.board ||
    layout.visible.bet ||
    layout.visible.auto ||
    layout.visible.stats;

  const boardElement = layout.visible.board && (
    <DockablePanel
      id="board"
      title="Tower Board"
      isFloating={layout.floating.board}
      position={layout.positions.board}
      onToggleFloat={handleToggleFloat}
      onUpdateGeometry={handleUpdateGeometry}
      onFocus={handleFocusPanel}
      defaultWidth={480}
      minWidth={320}
      minHeight={360}
    >
      <TowerBoard
        risk={risk}
        onChangeRisk={handleChangeRisk}
        status={status}
        currentFloor={currentFloor}
        picks={picks}
        mineMap={mineMap}
        betAmount={betAmount}
        currentMultiplier={currentMultiplier}
        lastClearedFloor={lastClearedFloor}
        onPickTile={handlePickTile}
        onRandomPick={handleRandomPick}
        onCashOut={handleCashOut}
        autoBetActive={autoBetActive}
      />
    </DockablePanel>
  );

  const betElement = layout.visible.bet && (
    <DockablePanel
      id="bet"
      title="Bet Panel"
      isFloating={layout.floating.bet}
      position={layout.positions.bet}
      onToggleFloat={handleToggleFloat}
      onUpdateGeometry={handleUpdateGeometry}
      onFocus={handleFocusPanel}
      defaultWidth={370}
      minWidth={300}
      minHeight={240}
    >
      <BetPanel
        betAmount={betAmount}
        onChangeBetAmount={setBetAmount}
        balance={balance}
        risk={risk}
        onChangeRisk={handleChangeRisk}
        status={status}
        floorsCleared={picks.length}
        currentMultiplier={currentMultiplier}
        nextMultiplier={nextMultiplier}
        onPlaceBet={() => void handlePlaceBet()}
        onCashOut={handleCashOut}
        autoBetActive={autoBetActive}
      />
    </DockablePanel>
  );

  const autoElement = layout.visible.auto && (
    <DockablePanel
      id="auto"
      title="Auto Bet"
      isFloating={layout.floating.auto}
      position={layout.positions.auto}
      onToggleFloat={handleToggleFloat}
      onUpdateGeometry={handleUpdateGeometry}
      onFocus={handleFocusPanel}
      defaultWidth={370}
      minWidth={300}
      minHeight={280}
    >
      <AutoBetPanel
        config={autoConfig}
        onChange={setAutoConfig}
        risk={risk}
        autoBetActive={autoBetActive}
        roundsDone={autoRoundsDone}
        autoProfit={autoProfit}
        statusMessage={autoStatusMsg}
        onStart={() => void handleStartAutoBet()}
        onStop={handleStopAutoBet}
        isManualPlaying={status === 'playing'}
        canStart={betAmount > 0 && betAmount <= balance}
      />
    </DockablePanel>
  );

  const statsElement = layout.visible.stats && (
    <DockablePanel
      id="stats"
      title="Live Stats"
      isFloating={layout.floating.stats}
      position={layout.positions.stats}
      onToggleFloat={handleToggleFloat}
      onUpdateGeometry={handleUpdateGeometry}
      onFocus={handleFocusPanel}
      defaultWidth={360}
      minWidth={290}
      minHeight={280}
    >
      <LiveStatsPanel
        stats={stats}
        history={history}
        onResetStats={() => {
          soundEngine.playClick();
          setStats(DEFAULT_STATS);
          setHistory([]);
        }}
        onVerifyRound={(item) => {
          soundEngine.playClick();
          setPfVerifyItem(item);
          setPfModalOpen(true);
        }}
      />
    </DockablePanel>
  );

  return (
    <div className="min-h-screen bg-[#0D0E12] text-[#F3F4F6] flex flex-col">
      <HeaderBar
        balance={balance}
        onOpenTopUp={() => {
          soundEngine.playClick();
          setBalanceModalOpen(true);
        }}
        layout={layout}
        onTogglePanelVisible={handleTogglePanelVisible}
        onFixAll={handleFixAll}
        onOpenProvablyFair={() => {
          soundEngine.playClick();
          setPfVerifyItem(null);
          setPfModalOpen(true);
        }}
        audio={audio}
        onUpdateAudio={setAudio}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {!anyVisible && (
          <div className="rounded-xl bg-[#15171D] border border-[#242733] p-8 text-center max-w-md mx-auto mt-10 space-y-3">
            <p className="text-sm text-[#C5CAD6]">All workspace panels are hidden.</p>
            <button
              type="button"
              onClick={handleFixAll}
              className="px-4 py-2 rounded-lg bg-[#F5C438] text-[#0D0E12] text-xs font-bold cursor-pointer"
            >
              Restore All Panels
            </button>
          </div>
        )}

        {/* Fixed / Docked Workspace Grid */}
        <div className="flex flex-col lg:flex-row items-start justify-center gap-4">
          {showDockedBoard && (
            <div className="w-full lg:flex-1 lg:max-w-[540px]">{boardElement}</div>
          )}

          {hasMiddleCol && (
            <div className="w-full lg:w-[370px] shrink-0 flex flex-col gap-4">
              {showDockedBet && betElement}
              {showDockedAuto && autoElement}
            </div>
          )}

          {showDockedStats && (
            <div className="w-full lg:w-[350px] shrink-0">{statsElement}</div>
          )}
        </div>

        {/* Floating Panels Portal Layer */}
        {layout.visible.board && layout.floating.board && boardElement}
        {layout.visible.bet && layout.floating.bet && betElement}
        {layout.visible.auto && layout.floating.auto && autoElement}
        {layout.visible.stats && layout.floating.stats && statsElement}
      </main>

      <ProvablyFairModal
        open={pfModalOpen}
        onClose={() => setPfModalOpen(false)}
        seeds={seeds}
        onChangeClientSeed={(nextClient) => {
          soundEngine.playClick();
          setSeeds((prev) => ({ ...prev, clientSeed: nextClient }));
        }}
        onRotateServerSeed={() => void handleRotateServerSeed()}
        isPlaying={status === 'playing' || autoBetActive}
        initialRound={pfVerifyItem}
      />

      <BalanceModal
        open={balanceModalOpen}
        onClose={() => setBalanceModalOpen(false)}
        balance={balance}
        onAddFunds={(amt) => {
          soundEngine.playCashOut();
          setBalance((prev) => Math.round((prev + amt) * 100) / 100);
        }}
        onResetBalance={() => {
          soundEngine.playClick();
          setBalance(DEFAULT_BALANCE);
        }}
      />
    </div>
  );
}
