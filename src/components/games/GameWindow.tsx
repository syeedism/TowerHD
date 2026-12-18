import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CloudRain,
  Crown,
  Dices,
  Gem,
  Gift,
  Grid3X3,
  Coins,
  Crosshair,
  Hourglass,
  Palette,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Spade,
  Sun,
  Swords,
  TrendingUp,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { soundFX } from '../../lib/sound';
import type {
  BetRecord,
  ClientLudoMatch,
  ClientUser,
  GameHouseEdges,
  GameType,
  LudoLobbySummary,
  RainConfig,
  SiteSettings,
  WalletType,
} from '../../types';
import { formatCryptoAmount } from '../CryptoIcon';
import { MinesGame } from './MinesGame';
import { DiceGame } from './DiceGame';
import { TowerGame } from './TowerGame';
import { BlackjackGame } from './BlackjackGame';
import { BaccaratGame } from './BaccaratGame';
import { LimboGame } from './LimboGame';
import { KenoGame } from './KenoGame';
import { AureliaKenoGame } from './AureliaKenoGame';
import { CrashGame } from './CrashGame';
import { SlideGame } from './SlideGame';
import { ColorGame } from './ColorGame';
import { SandsOfAmunGame } from './SandsOfAmunGame';
import { LudoGame } from './LudoGame';
import { PokerGame } from './poker/PokerGame';
import { AureliaTowerGame } from './aureliaTower/AureliaTowerGame';
import { ChronoDropGame } from './chronoDrop/ChronoDropGame';
import { CoinFlipGame } from './coinFlip/CoinFlipGame';
import { TargetDropGame } from './targetDrop/TargetDropGame';
import { AutoBetPanel } from './AutoBetPanel';
import {
  accumulateGameSessionStats,
  createEmptyGameSessionStats,
} from './gameSession';

const DEFAULT_GAME_HOUSE_EDGES: Record<GameType, number> = {
  mines: 1,
  dice: 1,
  tower: 1,
  blackjack: 0.5,
  baccarat: 1,
  limbo: 1,
  keno: 1,
  crash: 1,
  slide: 1,
  color_game: 1,
  sands_of_amun: 1,
  ludo: 2,
  poker: 0,
  aurelia_keno: 1.5,
  aurelia_tower: 1,
  chrono_drop: 1,
  coin_flip: 1,
  target_drop: 2,
};

const GAME_META: Record<
  GameType,
  { label: string; icon: typeof Gem; iconBg: string }
> = {
  mines: {
    label: 'Mines',
    icon: Gem,
    iconBg: 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950',
  },
  dice: {
    label: 'Dice',
    icon: Dices,
    iconBg: 'bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950',
  },
  tower: {
    label: 'Tower',
    icon: Building2,
    iconBg: 'bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950',
  },
  blackjack: {
    label: 'Blackjack',
    icon: Spade,
    iconBg: 'bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white',
  },
  baccarat: {
    label: 'Baccarat',
    icon: Crown,
    iconBg: 'bg-gradient-to-br from-rose-500 to-red-600 text-white',
  },
  limbo: {
    label: 'Limbo',
    icon: Rocket,
    iconBg: 'bg-gradient-to-br from-orange-400 to-amber-500 text-slate-950',
  },
  keno: {
    label: 'Keno',
    icon: Grid3X3,
    iconBg: 'bg-gradient-to-br from-teal-400 to-emerald-600 text-slate-950',
  },
  crash: {
    label: 'Crash',
    icon: TrendingUp,
    iconBg: 'bg-gradient-to-br from-orange-500 to-red-600 text-white',
  },
  slide: {
    label: 'Slide',
    icon: SlidersHorizontal,
    iconBg: 'bg-gradient-to-br from-sky-400 to-blue-600 text-white',
  },
  color_game: {
    label: 'Color Game',
    icon: Palette,
    iconBg: 'bg-gradient-to-br from-red-500 to-orange-500 text-white',
  },
  sands_of_amun: {
    label: 'Sands of Amun',
    icon: Sun,
    iconBg: 'bg-gradient-to-br from-amber-400 via-yellow-500 to-orange-600 text-stone-950',
  },
  ludo: {
    label: 'PvP Ludo',
    icon: Swords,
    iconBg: 'bg-gradient-to-br from-cyan-500 to-emerald-500 text-stone-950',
  },
  poker: {
    label: 'PvP Poker',
    icon: Spade,
    iconBg: 'bg-gradient-to-br from-emerald-500 via-teal-500 to-amber-400 text-stone-950',
  },
  aurelia_tower: {
    label: 'Aurelia Tower',
    icon: Crown,
    iconBg: 'bg-gradient-to-br from-yellow-400 via-orange-500 to-red-600 text-stone-950',
  },
  aurelia_keno: {
    label: 'Aurelia Keno',
    icon: Grid3X3,
    iconBg: 'bg-gradient-to-br from-amber-400 to-yellow-600 text-stone-950',
  },
  target_drop: {
    label: 'Target Drop',
    icon: Crosshair,
    iconBg: 'bg-gradient-to-br from-yellow-400 to-rose-500 text-stone-950',
  },
  coin_flip: {
    label: 'Coin Flip',
    icon: Coins,
    iconBg: 'bg-gradient-to-br from-amber-400 to-orange-500 text-stone-950',
  },
  chrono_drop: {
    label: 'ChronoDrop',
    icon: Hourglass,
    iconBg: 'bg-gradient-to-br from-red-600 via-amber-400 to-orange-500 text-stone-950',
  },
};

interface GameWindowProps {
  game: GameType;
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  rates: RainConfig['rates'];
  gameHouseEdges?: GameHouseEdges;
  walletType: WalletType;
  ludoLobbies?: LudoLobbySummary[];
  latestLudoMatch?: ClientLudoMatch | null;
  pokerRefreshTick?: number;
  initialPokerJoinCode?: string | null;
  disableEscapeClose?: boolean;
  onWalletTypeChange: (w: WalletType) => void;
  onLobbiesUpdated?: (lobbies: LudoLobbySummary[]) => void;
  onUserUpdate: (u: ClientUser) => void;
  onBetCompleted: (b: BetRecord) => void;
  onRequireAuth: () => void;
  onOpenProvablyFair?: (bet?: BetRecord | null) => void;
  onClose: () => void;
}

export function GameWindow({
  game,
  user,
  siteSettings,
  rates,
  gameHouseEdges,
  walletType,
  ludoLobbies = [],
  latestLudoMatch = null,
  pokerRefreshTick = 0,
  initialPokerJoinCode = null,
  disableEscapeClose = false,
  onWalletTypeChange,
  onLobbiesUpdated,
  onUserUpdate,
  onBetCompleted,
  onRequireAuth,
  onOpenProvablyFair,
  onClose,
}: GameWindowProps) {
  const [muted, setMuted] = useState(soundFX.muted);
  const [sessionStats, setSessionStats] = useState(createEmptyGameSessionStats);
  const seenBetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    seenBetIdsRef.current = new Set();
    setSessionStats(createEmptyGameSessionStats());
  }, [game]);

  const handleBetCompleted = useCallback(
    (bet: BetRecord) => {
      if (bet.id && seenBetIdsRef.current.has(bet.id)) return;
      if (bet.id) seenBetIdsRef.current.add(bet.id);
      setSessionStats((previous) => accumulateGameSessionStats(previous, bet));
      onBetCompleted(bet);
    },
    [onBetCompleted]
  );

  const resetSessionStats = useCallback(() => {
    setSessionStats(createEmptyGameSessionStats());
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (disableEscapeClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disableEscapeClose, onClose]);

  const toggleMute = () => {
    soundFX.muted = !soundFX.muted;
    setMuted(soundFX.muted);
  };

  const meta = GAME_META[game];
  const GameIcon = meta.icon;
  const edge = gameHouseEdges?.[game] ?? DEFAULT_GAME_HOUSE_EDGES[game];
  const isDisabled = Boolean(siteSettings?.disabledGames?.includes(game));
  const isAutoBetUnsupported =
    game === 'mines' || game === 'tower' || game === 'blackjack' || game === 'ludo' || game === 'poker';
  const autoBetUnsupportedReason =
    game === 'mines'
      ? 'Mines needs manual tile picks after each bet. Live session stats still track every round.'
      : game === 'tower'
        ? 'Tower needs manual floor picks after each bet. Live session stats still track every round.'
        : game === 'blackjack'
          ? 'Blackjack needs manual hit/stand decisions. Live session stats still track every hand.'
          : game === 'ludo'
            ? 'PvP Ludo needs manual rolls and moves. Live session stats track completed matches.'
            : game === 'poker'
              ? 'PvP Poker is live multiplayer at real tables and tournaments.'
            : undefined;

  const selectedBalance = user
    ? walletType === 'bonus'
      ? user.bonusBalanceUsdt || 0
      : walletType === 'rain'
        ? user.rainBalanceUsdt || 0
        : user.balances.USDT || 0
    : 0;

  const walletConfig =
    walletType === 'rain'
      ? {
          label: 'Rain Wallet',
          Icon: CloudRain,
          className:
            'bg-cyan-500/10 border-cyan-500/40 text-cyan-800 dark:text-cyan-200',
          iconClass: 'text-cyan-600 dark:text-cyan-400',
        }
      : walletType === 'bonus'
        ? {
            label: 'Bonus Wallet',
            Icon: Gift,
            className:
              'bg-violet-500/10 border-violet-500/40 text-violet-800 dark:text-violet-200',
            iconClass: 'text-violet-600 dark:text-violet-400',
          }
        : {
            label: 'Main Wallet',
            Icon: Wallet,
            className:
              'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-200',
            iconClass: 'text-emerald-600 dark:text-emerald-400',
          };

  const SelectedWalletIcon = walletConfig.Icon;

  return (
    <div
      className="game-engine-shell fixed inset-0 z-[45] bg-[var(--valence-bg)] dark:bg-[#111113] flex flex-col overflow-y-auto animate-fade-up"
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.label} game window`}
    >
      <div className="game-engine-atmosphere" aria-hidden="true">
        <div className={`game-engine-orb game-engine-orb-a ${meta.iconBg}`} />
        <div className={`game-engine-orb game-engine-orb-b ${meta.iconBg}`} />
        <div className="game-engine-grid" />
      </div>
      <div className="game-engine-scanline" aria-hidden="true" />

      {/* Minimal Dedicated Window Header */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-6 border-b border-stone-200 dark:border-amber-500/[0.14] bg-white/90 dark:bg-[#161518]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg ${meta.iconBg} flex items-center justify-center shrink-0 shadow-xs animate-scale-breathe`}
            >
              <GameIcon className="w-3.5 h-3.5" />
            </div>
            <h1 className="font-display text-sm sm:text-base font-bold text-stone-950 dark:text-white truncate">
              {meta.label}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 ${walletConfig.className}`}
              title="Active selected wallet balance"
            >
              <SelectedWalletIcon className={`w-3.5 h-3.5 shrink-0 ${walletConfig.iconClass}`} />
              <span className="hidden sm:inline">{walletConfig.label}</span>
              <span className="font-mono tabular-nums font-bold">
                {formatCryptoAmount(selectedBalance, 'USDT')} USDT
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-all"
            >
              Sign In to Play
            </button>
          )}

          {onOpenProvablyFair && (
            <button
              type="button"
              onClick={() => onOpenProvablyFair(null)}
              className="hidden p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-stone-700 dark:text-stone-300 cursor-pointer transition-colors sm:inline-flex items-center gap-1.5"
              title="Provably Fair & Seed Verification"
              aria-label="Open provably fair verification"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
              <span className="hidden lg:inline text-xs font-semibold">Provably Fair</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-stone-700 dark:text-stone-300 cursor-pointer transition-colors"
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-500" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-[#2C2830] border border-stone-200 dark:border-amber-500/[0.15] text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-white cursor-pointer transition-colors"
            title="Close game window"
            aria-label="Close game window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Focused Game Panel Container */}
      <main
        className={`relative z-10 flex-1 flex flex-col justify-center ${
          game === 'aurelia_tower' || game === 'chrono_drop' || game === 'poker' ? 'p-2.5 sm:p-4' : 'p-3 sm:p-6'
        }`}
      >
        <div className="w-full max-w-6xl mx-auto space-y-3">
          {isDisabled && (
            <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {user?.isAdmin
                ? `This game (${meta.label}) is paused for players. Admin preview active.`
                : `This game (${meta.label}) is temporarily paused by site administrators.`}
            </div>
          )}

          {game !== 'aurelia_tower' && game !== 'chrono_drop' && game !== 'poker' && (
            <AutoBetPanel
              gameLabel={meta.label}
              balance={selectedBalance}
              userSignedIn={Boolean(user)}
              onRequireAuth={onRequireAuth}
              unsupported={isAutoBetUnsupported}
              unsupportedReason={autoBetUnsupportedReason}
              sessionStats={sessionStats}
              onResetSessionStats={resetSessionStats}
              completedRounds={sessionStats.rounds}
              onOpenProvablyFair={() => onOpenProvablyFair?.(null)}
            />
          )}

          <div key={game} className="animate-game-pop game-engine-content">
            {game === 'mines' && (
              <MinesGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'dice' && (
              <DiceGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'tower' && (
              <TowerGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'blackjack' && (
              <BlackjackGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'baccarat' && (
              <BaccaratGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'target_drop' && (
              <TargetDropGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'coin_flip' && (
              <CoinFlipGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'limbo' && (
              <LimboGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'keno' && (
              <KenoGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'aurelia_keno' && (
              <AureliaKenoGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'crash' && (
              <CrashGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'slide' && (
              <SlideGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'color_game' && (
              <ColorGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'sands_of_amun' && (
              <SandsOfAmunGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'poker' && (
              <PokerGame
                user={user}
                pokerRefreshTick={pokerRefreshTick}
                initialJoinCode={initialPokerJoinCode}
                onUserUpdate={onUserUpdate}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'ludo' && (
              <LudoGame
                user={user}
                houseEdge={edge}
                walletType={walletType}
                ludoLobbies={ludoLobbies}
                latestLudoMatch={latestLudoMatch}
                onWalletTypeChange={onWalletTypeChange}
                onLobbiesUpdated={onLobbiesUpdated || (() => undefined)}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
              />
            )}
            {game === 'chrono_drop' && (
              <ChronoDropGame
                user={user}
                rates={rates}
                houseEdge={edge}
                siteSettings={siteSettings}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
                onOpenProvablyFair={onOpenProvablyFair}
              />
            )}
            {game === 'aurelia_tower' && (
              <AureliaTowerGame
                user={user}
                rates={rates}
                houseEdge={edge}
                walletType={walletType}
                onWalletTypeChange={onWalletTypeChange}
                onUserUpdate={onUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={onRequireAuth}
                onOpenProvablyFair={onOpenProvablyFair}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
