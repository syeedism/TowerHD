import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
  Flag,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Timer,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import {
  LUDO_HOME_STRETCH,
  LUDO_OUTER_TRACK,
  LUDO_STAR_GLOBAL_INDICES,
  LUDO_YARD_SLOTS,
  getTokenBoardPoint,
} from '../../lib/ludoBoard';
import { soundFX } from '../../lib/sound';
import type {
  BetRecord,
  ClientLudoMatch,
  ClientUser,
  LudoColor,
  LudoLobbySummary,
  LudoMode,
  WalletType,
} from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { PlayerAvatar } from '../PlayerAvatar';

interface LudoGameProps {
  user: ClientUser | null;
  houseEdge: number;
  walletType: WalletType;
  ludoLobbies: LudoLobbySummary[];
  latestLudoMatch: ClientLudoMatch | null;
  onWalletTypeChange: (w: WalletType) => void;
  onLobbiesUpdated: (lobbies: LudoLobbySummary[]) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
}

const COLOR_STYLES: Record<
  LudoColor,
  {
    name: string;
    bg: string;
    softBg: string;
    border: string;
    text: string;
    pawnFill: string;
    pawnRing: string;
    triangleHex: string;
  }
> = {
  red: {
    name: 'Crimson',
    bg: 'bg-rose-600',
    softBg: 'bg-rose-500/15 dark:bg-rose-500/20',
    border: 'border-rose-500/50',
    text: 'text-rose-600 dark:text-rose-400',
    pawnFill: 'bg-gradient-to-br from-rose-400 via-red-500 to-rose-700',
    pawnRing: 'ring-rose-300',
    triangleHex: '#e11d48',
  },
  green: {
    name: 'Emerald',
    bg: 'bg-emerald-600',
    softBg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
    border: 'border-emerald-500/50',
    text: 'text-emerald-600 dark:text-emerald-400',
    pawnFill: 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-700',
    pawnRing: 'ring-emerald-200',
    triangleHex: '#059669',
  },
  yellow: {
    name: 'Solar',
    bg: 'bg-amber-500',
    softBg: 'bg-amber-500/15 dark:bg-amber-500/20',
    border: 'border-amber-500/50',
    text: 'text-amber-600 dark:text-amber-400',
    pawnFill: 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500',
    pawnRing: 'ring-amber-100',
    triangleHex: '#f59e0b',
  },
  blue: {
    name: 'Cobalt',
    bg: 'bg-sky-600',
    softBg: 'bg-sky-500/15 dark:bg-sky-500/20',
    border: 'border-sky-500/50',
    text: 'text-sky-600 dark:text-sky-400',
    pawnFill: 'bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-700',
    pawnRing: 'ring-sky-200',
    triangleHex: '#0284c7',
  },
};

const START_CELL_ARROWS: Record<number, { color: LudoColor; arrow: string }> = {
  0: { color: 'red', arrow: '→' },
  13: { color: 'green', arrow: '↓' },
  26: { color: 'yellow', arrow: '←' },
  39: { color: 'blue', arrow: '↑' },
};

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ value, rolling }: { value: number | null; rolling: boolean }) {
  const shown = rolling ? Math.max(1, ((value ?? 3) % 6) + 1) : value ?? 6;
  const pips = PIP_LAYOUTS[shown] || PIP_LAYOUTS[6];
  return (
    <div
      className={`w-14 h-14 rounded-2xl bg-gradient-to-br from-white via-stone-100 to-stone-200 dark:from-stone-100 dark:to-stone-300 border-2 border-amber-400/70 shadow-lg p-2.5 grid grid-cols-3 grid-rows-3 place-items-center ${
        rolling ? 'animate-ludo-dice-shake' : ''
      }`}
    >
      {Array.from({ length: 9 }, (_, idx) => (
        <span
          key={idx}
          className={`w-2.5 h-2.5 rounded-full transition-transform duration-150 ${
            pips.includes(idx)
              ? shown === 6
                ? 'bg-rose-600 scale-100 shadow-xs'
                : 'bg-stone-900 scale-100'
              : 'scale-0 opacity-0'
          }`}
        />
      ))}
    </div>
  );
}

export function LudoGame({
  user,
  houseEdge,
  walletType,
  ludoLobbies,
  latestLudoMatch,
  onWalletTypeChange,
  onLobbiesUpdated,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
}: LudoGameProps) {
  const [mode, setMode] = useState<LudoMode>('pvp');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [stakeInput, setStakeInput] = useState('2');
  const [activeMatch, setActiveMatch] = useState<ClientLudoMatch | null>(null);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | 'leave' | 'roll' | 'move' | 'forfeit' | null>(null);
  const [rollingDiceAnim, setRollingDiceAnim] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [nowTs, setNowTs] = useState(Date.now());

  // Step-by-step pawn hop animation override
  const [hopOverride, setHopOverride] = useState<{
    seatIndex: number;
    tokenId: number;
    progress: number;
    hopTick: number;
  } | null>(null);
  const [captureFlash, setCaptureFlash] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);

  const lastSeqRef = useRef<number>(0);
  const lastWinNotifiedMatchRef = useRef<string | null>(null);
  const animTimersRef = useRef<number[]>([]);

  const clearAnimTimers = useCallback(() => {
    for (const id of animTimersRef.current) {
      window.clearTimeout(id);
    }
    animTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAnimTimers();
  }, [clearAnimTimers]);

  // Countdown tick for active match turn deadline
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'PLAYING') return;
    const t = window.setInterval(() => setNowTs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [activeMatch?.id, activeMatch?.status]);

  // Initial lobby & active match hydration
  const fetchLobbies = useCallback(async () => {
    try {
      const res = await apiRequest<{
        lobbies: LudoLobbySummary[];
        activeMatch: ClientLudoMatch | null;
      }>('/api/ludo/lobbies');
      if (Array.isArray(res.lobbies)) {
        onLobbiesUpdated(res.lobbies);
      }
      if (res.activeMatch) {
        setActiveMatch((prev) => {
          if (prev && (prev.status === 'FINISHED' || prev.status === 'CANCELLED') && prev.id !== res.activeMatch!.id) {
            return res.activeMatch;
          }
          return res.activeMatch;
        });
      }
    } catch {
      // Ignore transient lobby fetch errors
    }
  }, [onLobbiesUpdated]);

  useEffect(() => {
    void fetchLobbies();
  }, [fetchLobbies, user?.id]);

  // Sync live WS match updates into activeMatch
  useEffect(() => {
    if (!latestLudoMatch) return;
    setActiveMatch((prev) => {
      if (prev && prev.id === latestLudoMatch.id) {
        return latestLudoMatch;
      }
      if (
        !prev &&
        user &&
        (latestLudoMatch.status === 'WAITING' || latestLudoMatch.status === 'PLAYING') &&
        latestLudoMatch.seats.some((s) => s.userId === user.id && !s.forfeited)
      ) {
        return latestLudoMatch;
      }
      return prev;
    });
  }, [latestLudoMatch, user]);

  // Safety polling when in an active room (covers WS hiccups)
  useEffect(() => {
    if (!activeMatch || (activeMatch.status !== 'WAITING' && activeMatch.status !== 'PLAYING')) {
      return;
    }
    const matchId = activeMatch.id;
    const timer = window.setInterval(() => {
      void apiRequest<{ match: ClientLudoMatch }>(`/api/ludo/matches/${matchId}`)
        .then((res) => {
          if (res.match) {
            setActiveMatch((prev) =>
              prev && prev.id === res.match.id && res.match.updatedAt >= prev.updatedAt
                ? res.match
                : prev
            );
          }
        })
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeMatch?.id, activeMatch?.status]);

  // Animate step-by-step pawn hops & sound FX whenever a new moveSeq arrives
  useEffect(() => {
    if (!activeMatch) {
      lastSeqRef.current = 0;
      setHopOverride(null);
      return;
    }
    const move = activeMatch.lastMove;
    if (!move || move.seq <= lastSeqRef.current) {
      if (activeMatch.moveSeq === 0) lastSeqRef.current = 0;
      return;
    }
    lastSeqRef.current = move.seq;
    clearAnimTimers();

    if (move.tokenId !== null && move.toProgress >= 0) {
      const steps: number[] = [];
      if (move.fromProgress === -1) {
        steps.push(0);
      } else {
        for (let p = move.fromProgress + 1; p <= move.toProgress; p++) {
          steps.push(p);
        }
      }

      if (steps.length > 0) {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const stepMs = reduced ? 0 : 120;

        if (stepMs === 0) {
          soundFX.pawnHop(0);
          setHopOverride(null);
        } else {
          steps.forEach((prog, idx) => {
            const t = window.setTimeout(() => {
              soundFX.pawnHop(idx);
              setHopOverride({
                seatIndex: move.seatIndex,
                tokenId: move.tokenId!,
                progress: prog,
                hopTick: idx + 1,
              });
            }, idx * stepMs);
            animTimersRef.current.push(t);
          });

          const endT = window.setTimeout(() => {
            setHopOverride(null);
            if (move.captured.length > 0) {
              soundFX.pawnCapture();
              const pt = getTokenBoardPoint(move.seatIndex, move.tokenId!, move.toProgress);
              setCaptureFlash({ x: pt.x, y: pt.y, key: move.seq });
            } else if (move.reachedHome) {
              soundFX.pawnHome();
            }
          }, steps.length * stepMs + 40);
          animTimersRef.current.push(endT);
        }
      }
    }

    if (
      activeMatch.status === 'FINISHED' &&
      activeMatch.winnerUserId === user?.id &&
      lastWinNotifiedMatchRef.current !== activeMatch.id
    ) {
      lastWinNotifiedMatchRef.current = activeMatch.id;
      soundFX.win();
      // Refresh user wallet + latest bet record
      void apiRequest<{ user: ClientUser | null; recentBets?: BetRecord[] }>('/api/bootstrap')
        .then((boot) => {
          if (boot.user) onUserUpdate(boot.user);
          if (Array.isArray(boot.recentBets)) {
            const ownBet = boot.recentBets.find(
              (b) => b.game === 'ludo' && b.userId === user?.id
            );
            if (ownBet) onBetCompleted(ownBet);
          }
        })
        .catch(() => undefined);
    } else if (
      activeMatch.status === 'FINISHED' &&
      activeMatch.winnerUserId !== user?.id &&
      lastWinNotifiedMatchRef.current !== activeMatch.id
    ) {
      lastWinNotifiedMatchRef.current = activeMatch.id;
      soundFX.bust();
    }
  }, [activeMatch, clearAnimTimers, onBetCompleted, onUserUpdate, user?.id]);

  // Clear capture ring after animation completes
  useEffect(() => {
    if (!captureFlash) return;
    const t = window.setTimeout(() => setCaptureFlash(null), 650);
    return () => window.clearTimeout(t);
  }, [captureFlash]);

  const effectiveWallet: WalletType = mode === 'pvp' ? 'main' : walletType;
  const stakeNum = Math.max(0, Number(stakeInput) || 0);
  const previewPot = stakeNum * playerCount;
  const previewWinnerPayout = previewPot * ((100 - houseEdge) / 100);

  const selectedBalance = user
    ? effectiveWallet === 'bonus'
      ? user.bonusBalanceUsdt || 0
      : effectiveWallet === 'rain'
        ? user.rainBalanceUsdt || 0
        : user.balances.USDT || 0
    : 0;

  const mySeat = useMemo(() => {
    if (!activeMatch || !user) return null;
    return activeMatch.seats.find((s) => s.userId === user.id && !s.forfeited) || null;
  }, [activeMatch, user]);

  const isMyTurn = Boolean(
    activeMatch &&
      mySeat &&
      activeMatch.status === 'PLAYING' &&
      activeMatch.currentTurnSeatIndex === mySeat.seatIndex
  );

  const canRoll = Boolean(isMyTurn && activeMatch?.turnPhase === 'ROLL' && !busyAction);
  const canMove = Boolean(
    isMyTurn &&
      activeMatch?.turnPhase === 'MOVE' &&
      (activeMatch.legalTokenIds?.length || 0) > 0 &&
      !busyAction
  );

  const handleCreateMatch = async () => {
    setErrorMsg('');
    if (!user) {
      onRequireAuth();
      return;
    }
    if (stakeNum <= 0) {
      setErrorMsg('Enter a positive stake amount.');
      return;
    }
    setBusyAction('create');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/create', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          playerCount,
          stakeUsdt: stakeNum,
          walletType: effectiveWallet,
        }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Ludo room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinMatch = async (matchId: string) => {
    setErrorMsg('');
    if (!user) {
      onRequireAuth();
      return;
    }
    setBusyAction('join');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/join', {
        method: 'POST',
        body: JSON.stringify({ matchId }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join Ludo room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenExistingMatch = async (matchId: string) => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ match: ClientLudoMatch }>(`/api/ludo/matches/${matchId}`);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load match.');
    }
  };

  const handleLeaveWaiting = async () => {
    if (!activeMatch) return;
    setErrorMsg('');
    setBusyAction('leave');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/leave', {
        method: 'POST',
        body: JSON.stringify({ matchId: activeMatch.id }),
      });
      soundFX.click();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to leave room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleForfeit = async () => {
    if (!activeMatch) return;
    setErrorMsg('');
    setBusyAction('forfeit');
    try {
      const res = await apiRequest<{
        match: ClientLudoMatch;
        lobbies: LudoLobbySummary[];
        user: ClientUser;
      }>('/api/ludo/forfeit', {
        method: 'POST',
        body: JSON.stringify({ matchId: activeMatch.id }),
      });
      soundFX.bust();
      onUserUpdate(res.user);
      onLobbiesUpdated(res.lobbies);
      setActiveMatch(res.match);
      setConfirmForfeit(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to forfeit match.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollDice = useCallback(async () => {
    if (!activeMatch || !canRoll) return;
    setErrorMsg('');
    setBusyAction('roll');
    setRollingDiceAnim(true);
    soundFX.diceRattle();
    try {
      const res = await apiRequest<{ match: ClientLudoMatch; user: ClientUser }>(
        '/api/ludo/roll',
        {
          method: 'POST',
          body: JSON.stringify({ matchId: activeMatch.id }),
        }
      );
      window.setTimeout(() => {
        setRollingDiceAnim(false);
      }, 240);
      setActiveMatch(res.match);
      onUserUpdate(res.user);
    } catch (err) {
      setRollingDiceAnim(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to roll dice.');
    } finally {
      setBusyAction(null);
    }
  }, [activeMatch, canRoll, onUserUpdate]);

  const handleMoveToken = useCallback(
    async (tokenId: number) => {
      if (!activeMatch || !canMove) return;
      if (!activeMatch.legalTokenIds.includes(tokenId)) return;
      setErrorMsg('');
      setBusyAction('move');
      try {
        const res = await apiRequest<{ match: ClientLudoMatch; user: ClientUser }>(
          '/api/ludo/move',
          {
            method: 'POST',
            body: JSON.stringify({ matchId: activeMatch.id, tokenId }),
          }
        );
        setActiveMatch(res.match);
        onUserUpdate(res.user);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid pawn move.');
      } finally {
        setBusyAction(null);
      }
    },
    [activeMatch, canMove, onUserUpdate]
  );

  // Keyboard shortcuts: Space to roll dice, 1-4 to pick legal pawn
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space' && canRoll) {
        e.preventDefault();
        void handleRollDice();
      } else if (canMove && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeMatch.legalTokenIds.includes(idx)) {
          e.preventDefault();
          void handleMoveToken(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMatch, canMove, canRoll, handleMoveToken, handleRollDice]);

  // Compute rendered pawns with overlap fanning for co-located tokens
  const renderedPawns = useMemo(() => {
    if (!activeMatch) return [];
    const raw: {
      key: string;
      seatIndex: number;
      tokenId: number;
      color: LudoColor;
      progress: number;
      point: { x: number; y: number };
      isLegal: boolean;
      isHopping: boolean;
      forfeited: boolean;
    }[] = [];

    for (const seat of activeMatch.seats) {
      for (const token of seat.tokens) {
        const isHopping =
          Boolean(
            hopOverride &&
              hopOverride.seatIndex === seat.seatIndex &&
              hopOverride.tokenId === token.id
          );
        const effProgress = isHopping ? hopOverride!.progress : token.progress;
        const point = getTokenBoardPoint(seat.seatIndex, token.id, effProgress);
        const isLegal = Boolean(
          canMove &&
            mySeat?.seatIndex === seat.seatIndex &&
            activeMatch.legalTokenIds.includes(token.id)
        );
        raw.push({
          key: `${seat.seatIndex}-${token.id}`,
          seatIndex: seat.seatIndex,
          tokenId: token.id,
          color: seat.color,
          progress: effProgress,
          point,
          isLegal,
          isHopping,
          forfeited: Boolean(seat.forfeited),
        });
      }
    }

    // Group overlapping tokens (same square) into subtle offsets
    const groups = new Map<string, typeof raw>();
    for (const item of raw) {
      const k = `${item.point.x.toFixed(2)}:${item.point.y.toFixed(2)}`;
      const list = groups.get(k) || [];
      list.push(item);
      groups.set(k, list);
    }

    const offsets = [
      { dx: -0.17, dy: -0.17 },
      { dx: 0.17, dy: -0.17 },
      { dx: -0.17, dy: 0.17 },
      { dx: 0.17, dy: 0.17 },
    ];

    return raw.map((item) => {
      const k = `${item.point.x.toFixed(2)}:${item.point.y.toFixed(2)}`;
      const grp = groups.get(k) || [item];
      if (grp.length <= 1 || item.progress === -1) {
        return { ...item, x: item.point.x, y: item.point.y, stackedCount: 1 };
      }
      const posIdx = grp.findIndex((g) => g.key === item.key);
      const off = offsets[posIdx % offsets.length];
      return {
        ...item,
        x: item.point.x + off.dx,
        y: item.point.y + off.dy,
        stackedCount: grp.length,
      };
    });
  }, [activeMatch, canMove, hopOverride, mySeat?.seatIndex]);

  // Helper: map 15x15 home stretch cells for quick styling
  const homeCellColorMap = useMemo(() => {
    const map = new Map<string, LudoColor>();
    const seatColors: LudoColor[] = ['red', 'green', 'yellow', 'blue'];
    for (let s = 0; s < 4; s++) {
      for (const cell of LUDO_HOME_STRETCH[s]) {
        map.set(`${cell.row}:${cell.col}`, seatColors[s]);
      }
    }
    return map;
  }, []);

  const trackCellMap = useMemo(() => {
    const map = new Map<string, number>();
    LUDO_OUTER_TRACK.forEach((cell, idx) => {
      map.set(`${cell.row}:${cell.col}`, idx);
    });
    return map;
  }, []);

  // =======================
  // ARENA LOBBY VIEW
  // =======================
  if (!activeMatch) {
    const waitingOrPlaying = ludoLobbies.filter(
      (l) => l.status === 'WAITING' || l.status === 'PLAYING'
    );

    return (
      <div className="space-y-5">
        {/* Compact Header */}
        <div className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-600 dark:text-cyan-400 font-semibold">
              <Swords className="w-3.5 h-3.5" />
              <span>Skill Game Zone · Provably Fair</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-950 dark:text-white tracking-tight">
              PvP Ludo Arena
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-xl">
              Challenge live players with your Main Wallet USDT or battle smart bots in 2P, 3P, or 4P tables. Server-authoritative rolls and instant winner payouts.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLobbies()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Rooms</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Match Builder Card */}
          <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-stone-950 dark:text-white">
                Create Match
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                House Fee: {houseEdge.toFixed(1)}%
              </span>
            </div>

            {/* Opponent Mode */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Match Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('pvp')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    mode === 'pvp'
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-800 dark:text-cyan-200 shadow-xs'
                      : 'bg-stone-50 dark:bg-[#121114] border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>vs Players (PvP)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('bots')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    mode === 'bots'
                      ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-200 shadow-xs'
                      : 'bg-stone-50 dark:bg-[#121114] border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>vs Bots (Solo)</span>
                </button>
              </div>
            </div>

            {/* Player Count */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Table Size
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPlayerCount(cnt)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                      playerCount === cnt
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-stone-50 dark:bg-[#121114] border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {cnt} Players
                  </button>
                ))}
              </div>
            </div>

            {/* Wallet Source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Wallet
                </span>
                {user && (
                  <span className="font-mono tabular-nums text-stone-600 dark:text-stone-300">
                    Avail: {formatCryptoAmount(selectedBalance, 'USDT')} USDT
                  </span>
                )}
              </div>
              {mode === 'pvp' ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-800 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Wallet className="w-3.5 h-3.5" />
                    Main Wallet (Required for PvP)
                  </span>
                  <span className="font-mono text-[11px] opacity-85">Instant Escrow</span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {(['main', 'rain', 'bonus'] as WalletType[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onWalletTypeChange(w)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold capitalize whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                        walletType === w
                          ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-200'
                          : 'bg-stone-50 dark:bg-[#121114] border-stone-200 dark:border-white/[0.08] text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stake Amount */}
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Entry Stake (USDT)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={0.01}
                  step="0.5"
                  value={stakeInput}
                  onChange={(e) => setStakeInput(e.target.value)}
                  className="w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/20 rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums font-bold text-stone-950 dark:text-white focus:outline-none focus:border-cyan-500"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-stone-500">
                  USDT
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 5, 10, 25].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStakeInput(String(preset))}
                    className="py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] text-[11px] font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-200 cursor-pointer transition-colors"
                  >
                    ${preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Pot Preview */}
            <div className="rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-white/[0.08] p-3.5 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Total Pot</div>
                <div className="font-mono tabular-nums text-sm font-bold text-stone-950 dark:text-white">
                  ${previewPot.toFixed(2)} USDT
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Winner Payout</div>
                <div className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  ${previewWinnerPayout.toFixed(2)} USDT
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCreateMatch()}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:brightness-105 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-all disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>
                {busyAction === 'create'
                  ? 'Creating Table...'
                  : mode === 'pvp'
                    ? `Create ${playerCount}P PvP Room`
                    : `Start ${playerCount}P Bot Match`}
              </span>
            </button>
          </div>

          {/* Open & Active Lobbies */}
          <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-amber-500/[0.12] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h3 className="font-display text-base font-bold text-stone-950 dark:text-white">
                  Live PvP Rooms
                </h3>
              </div>
              <span className="font-mono tabular-nums text-xs text-stone-500 dark:text-stone-400">
                {waitingOrPlaying.length} active
              </span>
            </div>

            {waitingOrPlaying.length === 0 ? (
              <div className="flex-1 p-8 flex flex-col items-center justify-center text-center space-y-2">
                <Swords className="w-8 h-8 text-stone-400 dark:text-stone-500" />
                <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                  No open PvP rooms right now
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm">
                  Create a 2P, 3P, or 4P room on the left for real players to join, or launch an instant solo match against bots.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-white/[0.07]">
                {waitingOrPlaying.map((lobby) => {
                  const isJoined = Boolean(
                    user && lobby.seats.some((s) => s.userId === user.id)
                  );
                  const isOpen = lobby.status === 'WAITING';
                  return (
                    <div
                      key={lobby.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayerAvatar
                          username={lobby.hostUsername}
                          avatarUrl={lobby.seats[0]?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold text-stone-950 dark:text-white">
                            <span className="truncate max-w-[130px]">{lobby.hostUsername}</span>
                            <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                              {lobby.seats.length}/{lobby.playerCount}P
                            </span>
                            <span
                              className={`text-[10px] font-mono ${
                                isOpen
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isOpen ? 'Open' : 'Playing'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-0.5">
                            Stake ${lobby.stakeUsdt.toFixed(2)} · Win Pot $
                            {lobby.winnerPayoutUsdt.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isJoined ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenExistingMatch(lobby.id)}
                            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            Resume Table
                          </button>
                        ) : isOpen ? (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleJoinMatch(lobby.id)}
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all disabled:opacity-50"
                          >
                            Join ${lobby.stakeUsdt.toFixed(2)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleOpenExistingMatch(lobby.id)}
                            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] text-stone-700 dark:text-stone-300 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            Spectate
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =======================
  // LIVE MATCH VIEW
  // =======================
  const activeSeat =
    activeMatch.seats.find((s) => s.seatIndex === activeMatch.currentTurnSeatIndex) ||
    activeMatch.seats[0];
  const turnSecondsLeft = Math.max(
    0,
    Math.ceil((activeMatch.turnDeadlineAt - nowTs) / 1000)
  );
  const turnBarPct = Math.max(0, Math.min(100, (turnSecondsLeft / 25) * 100));
  const seatByIndex = new Map(activeMatch.seats.map((s) => [s.seatIndex, s]));

  return (
    <div className="space-y-4">
      {/* Match Top Bar */}
      <div className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-stone-950 flex items-center justify-center shrink-0">
            <Swords className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm sm:text-base font-bold text-stone-950 dark:text-white">
                {activeMatch.playerCount}P {activeMatch.mode === 'pvp' ? 'PvP Ludo' : 'Ludo vs Bots'}
              </span>
              <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                #{activeMatch.id.slice(-6)}
              </span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-400 flex flex-wrap items-center gap-2">
              <span>Stake ${activeMatch.stakeUsdt.toFixed(2)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Winner Pot ${activeMatch.winnerPayoutUsdt.toFixed(2)} USDT
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{activeMatch.walletType} Wallet</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeMatch.status === 'WAITING' && mySeat && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleLeaveWaiting()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave &amp; Refund</span>
            </button>
          )}

          {activeMatch.status === 'PLAYING' && mySeat && !confirmForfeit && (
            <button
              type="button"
              onClick={() => setConfirmForfeit(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-rose-500/15 dark:bg-[#221F25] dark:hover:bg-rose-500/15 border border-stone-200 dark:border-white/[0.1] text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-rose-600 dark:hover:text-rose-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Forfeit</span>
            </button>
          )}

          {activeMatch.status === 'PLAYING' && mySeat && confirmForfeit && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleForfeit()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Confirm Forfeit
              </button>
              <button
                type="button"
                onClick={() => setConfirmForfeit(false)}
                className="px-2.5 py-1.5 rounded-lg bg-stone-200 dark:bg-[#221F25] text-xs font-semibold text-stone-700 dark:text-stone-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Keep Playing
              </button>
            </div>
          )}

          {(activeMatch.status === 'FINISHED' ||
            activeMatch.status === 'CANCELLED' ||
            !mySeat) && (
            <button
              type="button"
              onClick={() => setActiveMatch(null)}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Back to Arena
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Waiting Room Status Banner */}
      {activeMatch.status === 'WAITING' && (
        <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-cyan-600 dark:text-cyan-400 animate-pulse shrink-0" />
            <div>
              <div className="text-sm font-bold text-stone-950 dark:text-white">
                Waiting for Players ({activeMatch.seats.length}/{activeMatch.playerCount})
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Match starts automatically as soon as all seats are filled. You can leave anytime before start for a 100% refund.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
            Room #{activeMatch.id.slice(-6)}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 15x15 Interactive Animated Ludo Board */}
        <div className="lg:col-span-7 flex justify-center">
          <div className="relative w-full max-w-[540px] aspect-square rounded-2xl border-2 border-stone-300 dark:border-amber-500/30 bg-white dark:bg-[#141317] shadow-2xl overflow-hidden select-none">
            {/* Base 15x15 Track Grid */}
            <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))] w-full h-full">
              {Array.from({ length: 225 }, (_, i) => {
                const row = Math.floor(i / 15);
                const col = i % 15;
                const trackIdx = trackCellMap.get(`${row}:${col}`);
                const homeColor = homeCellColorMap.get(`${row}:${col}`);
                const startMeta =
                  trackIdx !== undefined ? START_CELL_ARROWS[trackIdx] : undefined;
                const isStar =
                  trackIdx !== undefined && LUDO_STAR_GLOBAL_INDICES.has(trackIdx);

                // Yard quadrants & center 3x3 rendered by dedicated overlays below
                const inYard =
                  (row < 6 && col < 6) ||
                  (row < 6 && col > 8) ||
                  (row > 8 && col > 8) ||
                  (row > 8 && col < 6);
                const inCenter = row >= 6 && row <= 8 && col >= 6 && col <= 8;

                if (inYard || inCenter) {
                  return <div key={`${row}-${col}`} className="pointer-events-none" />;
                }

                let cellClass =
                  'bg-[var(--valence-bg)] dark:bg-[#1B191F] border-[0.5px] border-stone-300/80 dark:border-white/[0.08]';
                if (startMeta) {
                  cellClass = `${COLOR_STYLES[startMeta.color].bg} text-white border-[0.5px] border-white/30`;
                } else if (homeColor) {
                  cellClass = `${COLOR_STYLES[homeColor].softBg} border-[0.5px] ${COLOR_STYLES[homeColor].border}`;
                } else if (isStar) {
                  cellClass =
                    'bg-amber-100/90 dark:bg-amber-500/15 border-[0.5px] border-amber-400/50';
                }

                return (
                  <div
                    key={`${row}-${col}`}
                    className={`relative flex items-center justify-center text-[10px] sm:text-xs font-bold ${cellClass}`}
                  >
                    {startMeta && <span className="leading-none">{startMeta.arrow}</span>}
                    {isStar && (
                      <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-500 dark:text-amber-300 fill-amber-400/50" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* 4 Corner Yards */}
            {(
              [
                { seatIdx: 0, color: 'red' as LudoColor, posClass: 'top-0 left-0' },
                { seatIdx: 1, color: 'green' as LudoColor, posClass: 'top-0 right-0' },
                { seatIdx: 2, color: 'yellow' as LudoColor, posClass: 'bottom-0 right-0' },
                { seatIdx: 3, color: 'blue' as LudoColor, posClass: 'bottom-0 left-0' },
              ] as const
            ).map((yard) => {
              const seat = seatByIndex.get(yard.seatIdx);
              const style = COLOR_STYLES[yard.color];
              const isTurn =
                activeMatch.status === 'PLAYING' &&
                activeMatch.currentTurnSeatIndex === yard.seatIdx;
              return (
                <div
                  key={yard.seatIdx}
                  className={`absolute ${yard.posClass} w-[40%] h-[40%] p-[4.5%] ${style.bg} ${
                    !seat ? 'opacity-35 saturate-50' : ''
                  } ${
                    isTurn ? 'ring-3 ring-inset ring-white/85' : ''
                  } transition-opacity`}
                >
                  <div className="w-full h-full rounded-2xl bg-white/95 dark:bg-[#17161B] shadow-inner border border-black/10 dark:border-white/10 relative">
                    {/* Seat Label Strip */}
                    <div className="absolute inset-x-2 top-1 flex items-center justify-between text-[9px] sm:text-[10px] font-bold">
                      <span className={`truncate max-w-[78%] ${style.text}`}>
                        {seat ? seat.username : 'Open Seat'}
                      </span>
                      {seat?.isBot && (
                        <Bot className="w-3 h-3 text-stone-400 shrink-0" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Base Yard Circular Pawn Slots */}
            {[0, 1, 2, 3].map((seatIdx) => {
              const color = (['red', 'green', 'yellow', 'blue'] as LudoColor[])[seatIdx];
              const slots = LUDO_YARD_SLOTS[seatIdx];
              const seatActive = Boolean(seatByIndex.get(seatIdx));
              return slots.map((pt, idx) => (
                <div
                  key={`slot-${seatIdx}-${idx}`}
                  style={{
                    left: `${(pt.x / 15) * 100}%`,
                    top: `${(pt.y / 15) * 100}%`,
                  }}
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[5.8%] h-[5.8%] rounded-full border-2 ${
                    COLOR_STYLES[color].border
                  } ${COLOR_STYLES[color].softBg} ${seatActive ? '' : 'opacity-35'}`}
                />
              ));
            })}

            {/* Center 3x3 Home Goal Triangles */}
            <div className="pointer-events-none absolute left-[40%] top-[40%] w-[20%] h-[20%] border border-stone-300 dark:border-white/15">
              <svg viewBox="0 0 100 100" className="w-full h-full block">
                <polygon points="0,0 50,50 0,100" fill={COLOR_STYLES.red.triangleHex} opacity="0.92" />
                <polygon points="0,0 100,0 50,50" fill={COLOR_STYLES.green.triangleHex} opacity="0.92" />
                <polygon points="100,0 100,100 50,50" fill={COLOR_STYLES.yellow.triangleHex} opacity="0.92" />
                <polygon points="0,100 50,50 100,100" fill={COLOR_STYLES.blue.triangleHex} opacity="0.92" />
                <circle cx="50" cy="50" r="16" fill="#18171A" stroke="#FBBF24" strokeWidth="3" />
              </svg>
              <Crown className="w-3.5 h-3.5 text-amber-300 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
            </div>

            {/* Capture Burst Effect */}
            {captureFlash && (
              <div
                key={`cap-${captureFlash.key}`}
                style={{
                  left: `${(captureFlash.x / 15) * 100}%`,
                  top: `${(captureFlash.y / 15) * 100}%`,
                }}
                className="pointer-events-none absolute w-[7%] h-[7%] rounded-full border-4 border-rose-500 animate-ludo-capture-ring z-30"
              />
            )}

            {/* Animated Pawns Layer */}
            {renderedPawns.map((pawn) => {
              const style = COLOR_STYLES[pawn.color];
              const sizeClass =
                pawn.stackedCount > 1 && pawn.progress >= 0
                  ? 'w-[4.6%] h-[4.6%]'
                  : 'w-[5.5%] h-[5.5%]';
              return (
                <button
                  key={pawn.key}
                  type="button"
                  disabled={!pawn.isLegal}
                  onClick={() => {
                    if (pawn.isLegal) void handleMoveToken(pawn.tokenId);
                  }}
                  style={{
                    left: `${(pawn.x / 15) * 100}%`,
                    top: `${(pawn.y / 15) * 100}%`,
                    transition:
                      'left 115ms cubic-bezier(0.22,1,0.36,1), top 115ms cubic-bezier(0.22,1,0.36,1)',
                  }}
                  title={`Pawn ${pawn.tokenId + 1}`}
                  aria-label={`${style.name} pawn ${pawn.tokenId + 1}${
                    pawn.isLegal ? ' — click to move' : ''
                  }`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${sizeClass} rounded-full flex items-center justify-center ${
                    style.pawnFill
                  } border-2 border-white shadow-[0_4px_10px_rgba(0,0,0,0.45)] ${
                    pawn.forfeited ? 'opacity-30' : ''
                  } ${
                    pawn.isHopping ? 'animate-ludo-pawn-hop z-40' : pawn.isLegal ? 'z-30 cursor-pointer hover:scale-110' : 'z-20 cursor-default'
                  }`}
                >
                  {pawn.isLegal && (
                    <span className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-white ring-2 ring-amber-400 animate-ludo-legal-pulse" />
                  )}
                  <span className="relative text-[9px] sm:text-[10px] font-mono font-extrabold text-white drop-shadow">
                    {pawn.tokenId + 1}
                  </span>
                </button>
              );
            })}

            {/* Victory / Cancelled Overlay */}
            {(activeMatch.status === 'FINISHED' || activeMatch.status === 'CANCELLED') && (
              <div className="absolute inset-0 z-40 bg-stone-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-up">
                <div className="w-full max-w-sm rounded-2xl border border-amber-400/45 bg-white dark:bg-[#18171A] p-5 text-center space-y-4 shadow-2xl">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 text-stone-950 flex items-center justify-center shadow-lg">
                    <Trophy className="w-6 h-6" />
                  </div>
                  {activeMatch.status === 'FINISHED' ? (
                    <>
                      <div className="space-y-1">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          Match Settled
                        </div>
                        <h3 className="font-display text-lg font-extrabold text-stone-950 dark:text-white">
                          {activeMatch.winnerUsername} Wins!
                        </h3>
                        <p className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          +${activeMatch.winnerPayoutUsdt.toFixed(2)} USDT
                        </p>
                      </div>
                      {activeMatch.serverSeed && (
                        <div className="text-left rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-white/[0.08] p-3 space-y-1 text-[10px] font-mono text-stone-600 dark:text-stone-400">
                          <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Provably Fair Seed Revealed</span>
                          </div>
                          <div className="truncate">Seed: {activeMatch.serverSeed}</div>
                          <div className="truncate">Client: {activeMatch.clientSeed}</div>
                          <div>Total Rolls: {activeMatch.rollCount}</div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-bold text-stone-950 dark:text-white">
                        Room Cancelled
                      </h3>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        All stakes have been refunded to participants.
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMatch(null);
                      }}
                      className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] text-xs font-bold text-stone-800 dark:text-stone-200 whitespace-nowrap cursor-pointer"
                    >
                      Lobby
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMatch(null);
                        void handleCreateMatch();
                      }}
                      className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-105 text-stone-950 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                    >
                      Play Again
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Turn Controller, Seats & Feed */}
        <div className="lg:col-span-5 space-y-4">
          {/* Interactive Dice & Turn Card */}
          <div className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    COLOR_STYLES[activeSeat.color].bg
                  }`}
                />
                <span className="font-display text-sm font-bold text-stone-950 dark:text-white truncate">
                  {activeMatch.status === 'WAITING'
                    ? 'Waiting for Opponents'
                    : activeMatch.status === 'FINISHED'
                      ? `Winner: ${activeMatch.winnerUsername}`
                      : isMyTurn
                        ? activeMatch.turnPhase === 'ROLL'
                          ? 'Your Turn — Roll Dice'
                          : 'Your Turn — Pick a Pawn'
                        : `${activeSeat.username}'s Turn`}
                </span>
              </div>

              {activeMatch.status === 'PLAYING' && (
                <div className="inline-flex items-center gap-1 font-mono tabular-nums text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  <Timer className="w-3.5 h-3.5" />
                  <span>{turnSecondsLeft}s</span>
                </div>
              )}
            </div>

            {activeMatch.status === 'PLAYING' && (
              <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    turnSecondsLeft <= 6 ? 'bg-rose-500' : 'bg-cyan-500'
                  }`}
                  style={{ width: `${turnBarPct}%` }}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-4 bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-white/[0.08] rounded-xl p-4">
              <DiceFace value={activeMatch.diceValue} rolling={rollingDiceAnim} />

              <div className="flex-1 min-w-0 space-y-2">
                {canRoll ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRollDice()}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-md transition-all"
                  >
                    <Dices className="w-4 h-4" />
                    <span>Roll Dice (Space)</span>
                  </button>
                ) : canMove ? (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      Rolled a {activeMatch.diceValue}! Click a pulsing pawn:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeMatch.legalTokenIds.map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleMoveToken(tid)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-mono font-extrabold text-xs whitespace-nowrap cursor-pointer transition-colors"
                        >
                          Pawn {tid + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-stone-600 dark:text-stone-400 space-y-0.5">
                    <div className="font-semibold text-stone-800 dark:text-stone-200">
                      {activeMatch.status === 'WAITING'
                        ? 'Lobby open for players...'
                        : activeMatch.status === 'FINISHED'
                          ? 'Match complete'
                          : activeSeat.isBot
                            ? `${activeSeat.username} is thinking...`
                            : `Waiting for ${activeSeat.username}...`}
                    </div>
                    {activeMatch.diceValue && (
                      <div className="font-mono text-[11px]">
                        Last Roll: {activeMatch.diceValue}
                        {activeMatch.consecutiveSixes > 0
                          ? ` (${activeMatch.consecutiveSixes}× six streak)`
                          : ''}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Seat Roster */}
          <div className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-700 dark:text-stone-300">
              <span>Players ({activeMatch.seats.length}/{activeMatch.playerCount})</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                <Coins className="w-3.5 h-3.5" />
                Pot ${activeMatch.potUsdt.toFixed(2)}
              </span>
            </div>

            <div className="space-y-2">
              {activeMatch.seats.map((seat) => {
                const style = COLOR_STYLES[seat.color];
                const isTurn =
                  activeMatch.status === 'PLAYING' &&
                  activeMatch.currentTurnSeatIndex === seat.seatIndex;
                const isMe = user?.id === seat.userId;
                return (
                  <div
                    key={seat.seatIndex}
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isTurn
                        ? `${style.softBg} ${style.border}`
                        : 'bg-stone-50 dark:bg-[#111113] border-stone-200 dark:border-white/[0.08]'
                    } ${seat.forfeited ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-2.5 h-8 rounded-full shrink-0 ${style.bg}`} />
                      <PlayerAvatar
                        username={seat.username}
                        avatarUrl={seat.avatarUrl}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-stone-950 dark:text-white">
                          <span className="truncate max-w-[120px]">{seat.username}</span>
                          {isMe && (
                            <span className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                              You
                            </span>
                          )}
                          {seat.isBot && (
                            <span className="text-[10px] font-mono text-stone-500">
                              Bot
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                          {seat.forfeited
                            ? 'Forfeited'
                            : isTurn
                              ? activeMatch.turnPhase === 'ROLL'
                                ? 'Rolling...'
                                : 'Choosing pawn...'
                              : `Captures: ${seat.capturesCount}`}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-xs font-bold text-stone-900 dark:text-white">
                        {seat.finishedCount}/4
                      </div>
                      <div className="text-[10px] text-stone-500 dark:text-stone-400">Home</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Concise Move Feed */}
          <div className="rounded-2xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-700 dark:text-stone-300">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Recent Moves
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-stone-500">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                Hash: {activeMatch.serverSeedHash.slice(0, 10)}…
              </span>
            </div>

            {activeMatch.recentMoves.length === 0 ? (
              <div className="text-xs text-stone-500 dark:text-stone-400 py-2">
                Roll 6 to bring a pawn onto your colored start arrow. Star ★ and start squares are safe zones!
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {activeMatch.recentMoves.slice(0, 6).map((evt) => (
                  <div
                    key={evt.seq}
                    className="flex items-center justify-between gap-2 text-[11px] bg-stone-50 dark:bg-[#111113] border border-stone-200/70 dark:border-white/[0.06] rounded-lg px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          COLOR_STYLES[evt.color].bg
                        }`}
                      />
                      <span className="font-semibold text-stone-900 dark:text-stone-200 truncate">
                        {evt.username}
                      </span>
                      <span className="text-stone-500 dark:text-stone-400 truncate">
                        {evt.reason
                          ? evt.reason
                          : evt.captured.length > 0
                            ? `captured ${evt.captured[0].username}!`
                            : evt.reachedHome
                              ? 'reached Home!'
                              : `moved pawn ${(evt.tokenId ?? 0) + 1}`}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 shrink-0">
                      🎲 {evt.dice}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
