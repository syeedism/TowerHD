import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Bell, ChevronDown, ExternalLink, Gamepad2, LogOut, Megaphone, Menu, MessageSquare, Moon, Settings, ShieldCheck, Snowflake, Sun, Swords, Trophy, User, Wallet, X } from 'lucide-react';
import { applyTheme, getStoredTheme, type ThemeMode } from './lib/theme';
import { applyWalletTheme } from './lib/walletTheme';
import {
  apiRequest,
  getSessionToken,
  registerUnauthorizedResumeHandler,
  setSessionToken,
} from './lib/api';
import {
  auth,
  getCurrentFirebaseIdToken,
  signOutFirebase,
  subscribeFirebaseAuth,
  waitForFirebaseAuthReady,
} from './lib/firebase';
import { DEFAULT_SITE_SETTINGS } from './lib/siteSettings';
import {
  registerNotificationServiceWorker,
  sendAdminPhoneNotification,
} from './lib/phoneNotify';
import { soundFX } from './lib/sound';
import type {
  AdminTxRequestAlert,
  BetRecord,
  ChatMessage,
  ClientLudoMatch,
  ClientUser,
  CoinDropRecord,
  DepositCurrencyConfig,
  GameType,
  LudoLobbySummary,
  PromoBannerConfig,
  RainConfig,
  RainRound,
  SiteSettings,
  SupportMessage,
  TransactionRecord,
  TriviaDropRecord,
  TxNotification,
  WagerRaceRecord,
  WalletType,
} from './types';
import { formatUsd } from './components/CryptoIcon';
import { TopWalletBar } from './components/TopWalletBar';
import { CashierModal } from './components/CashierModal';
import { AuthModal } from './components/AuthModal';
import { ProvablyFairModal } from './components/ProvablyFairModal';
import { ChatSidebar } from './components/ChatSidebar';
import { AppSidebar, type AppSectionId } from './components/AppSidebar';
import { HomeView } from './components/HomeView';
import { GamesHub } from './components/games/GamesHub';
import { GameWindow } from './components/games/GameWindow';
import { RainView } from './components/RainView';
import { WalletView } from './components/WalletView';
import { ProfileView } from './components/ProfileView';
import { SecurityView } from './components/SecurityView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { PlayerAvatar } from './components/PlayerAvatar';
import { NotificationBar, NotificationBell } from './components/NotificationBar';
import { PersonalChatBox } from './components/PersonalChatBox';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallPrompt';
import { StartupSplash } from './components/StartupSplash';

type SectionId = AppSectionId;

const DEFAULT_RAIN_CONFIG: RainConfig = {
  rewardPercent: 0.3,
  minBalanceUsd: 0.1,
  maxClaimUsd: 1,
  dropIntervalMinutes: 60,
  claimWindowMinutes: 5,
  payoutCurrency: 'USDT',
  autoRainEnabled: true,
  wagerRainEnabled: true,
  wagerRainPotUsd: 5,
  wagerRainMinWagerUsd: 1000,
  wagerRainMinOdd: 1.2,
  wagerRainLookbackDays: 7,
  wagerRainIntervalMinutes: 60,
  wagerRainJoinWindowMinutes: 5,
  rates: { USDT: 1 },
  gameHouseEdges: {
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
  },
};

function buildUserNotificationsFromTxs(txs: TransactionRecord[]): TxNotification[] {
  return txs
    .filter((t) => (t.type === 'deposit' || t.type === 'withdrawal') && t.status)
    .slice(0, 15)
    .map((t) => {
      const actionLabel = t.type === 'deposit' ? 'Deposit' : 'Withdrawal';
      const statusLabel =
        t.status === 'approved'
          ? 'approved'
          : t.status === 'rejected'
            ? 'rejected'
            : 'pending admin review';
      return {
        id: `notif_${t.id}`,
        txId: t.id,
        type: t.type as 'deposit' | 'withdrawal',
        status: t.status!,
        amount: Math.abs(t.amount),
        network: t.network,
        address: t.address,
        txHash: t.txHash,
        adminNote: t.adminNote,
        message: `${actionLabel} of $${Math.abs(t.amount).toFixed(2)} USDT is ${statusLabel}.`,
        createdAt: t.reviewedAt || t.createdAt,
        read: t.status !== 'pending',
      };
    });
}

export default function App() {
  const [section, setSection] = useState<SectionId>('home');
  const [cashierModal, setCashierModal] = useState<{
    open: boolean;
    tab: 'deposit' | 'withdraw';
    currencyId?: string;
  }>({ open: false, tab: 'deposit' });
  const [activeGame, setActiveGame] = useState<GameType>('mines');
  const [openedGameWindow, setOpenedGameWindow] = useState<GameType | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('poker');
    return code && code.trim() ? 'poker' : null;
  });
  const [selectedWallet, setSelectedWallet] = useState<WalletType>('main');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1280
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileQuickMenuOpen, setMobileQuickMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => applyTheme(getStoredTheme()));
  const [winterEffects, setWinterEffects] = useState(false);
  const [user, setUser] = useState<ClientUser | null>(null);
  const [rainConfig, setRainConfig] = useState<RainConfig>(DEFAULT_RAIN_CONFIG);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [promoBanners, setPromoBanners] = useState<PromoBannerConfig[]>([]);
  const [depositCurrencies, setDepositCurrencies] = useState<DepositCurrencyConfig[]>([]);
  const [currentRainRound, setCurrentRainRound] = useState<RainRound | null>(null);
  const [nextRainAt, setNextRainAt] = useState<number>(Date.now() + 60 * 60_000);
  const [rainHistory, setRainHistory] = useState<RainRound[]>([]);
  const [currentWagerRainRound, setCurrentWagerRainRound] = useState<RainRound | null>(null);
  const [nextWagerRainAt, setNextWagerRainAt] = useState<number>(Date.now() + 60 * 60_000);
  const [wagerRainHistory, setWagerRainHistory] = useState<RainRound[]>([]);
  const [wagerRaces, setWagerRaces] = useState<WagerRaceRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [pinnedChatMessage, setPinnedChatMessage] = useState<ChatMessage | null>(null);
  const [coinDrops, setCoinDrops] = useState<CoinDropRecord[]>([]);
  const [triviaDrops, setTriviaDrops] = useState<TriviaDropRecord[]>([]);
  const [ludoLobbies, setLudoLobbies] = useState<LudoLobbySummary[]>([]);
  const [pokerRefreshTick, setPokerRefreshTick] = useState(0);
  const [initialPokerJoinCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('poker');
    return code ? code.trim() : null;
  });
  const [latestLudoMatch, setLatestLudoMatch] = useState<ClientLudoMatch | null>(null);
  const [recentBets, setRecentBets] = useState<BetRecord[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(1);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [fairnessModalOpen, setFairnessModalOpen] = useState(false);
  const [inspectBet, setInspectBet] = useState<BetRecord | null>(null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [desktopChatOpen, setDesktopChatOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1180
  );
  const [walletRefreshTick, setWalletRefreshTick] = useState(0);
  const [adminQueueTick, setAdminQueueTick] = useState(0);
  const [focusPersonalChatUserId, setFocusPersonalChatUserId] = useState<string | null>(null);
  const [latestSupportMessage, setLatestSupportMessage] = useState<SupportMessage | null>(null);
  const [personalChatOpen, setPersonalChatOpen] = useState(false);

  const [userNotifications, setUserNotifications] = useState<TxNotification[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminTxRequestAlert[]>([]);

  useEffect(() => {
    applyWalletTheme(selectedWallet, theme);
  }, [selectedWallet, theme]);

  const [rainToast, setRainToast] = useState<{
    roundId: string;
    rainType?: 'balance' | 'wager';
    estimatedUsd: number;
    estimatedCrypto: number;
    currency: string;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverBootIdRef = useRef<string | null>(null);
  const resumePromiseRef = useRef<Promise<ClientUser | null> | null>(null);
  const explicitSignOutRef = useRef<boolean>(false);
  const userRef = useRef<ClientUser | null>(null);
  const themeRef = useRef<ThemeMode>(theme);
  const lastBootstrapAtRef = useRef<number>(0);
  const lastRainRoundSigRef = useRef<string>('');
  const currentRainRoundRef = useRef<RainRound | null>(null);
  const currentWagerRainRoundRef = useRef<RainRound | null>(null);
  const hasWsConnectedOnceRef = useRef<boolean>(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [profileMenuOpen]);

  useEffect(() => {
    // Player data is server-authoritative; the client no longer mirrors it to Firestore.
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    currentRainRoundRef.current = currentRainRound;
  }, [currentRainRound]);

  useEffect(() => {
    currentWagerRainRoundRef.current = currentWagerRainRound;
  }, [currentWagerRainRound]);

  useEffect(() => {
    document.title = `${siteSettings.siteName || 'HourDrop'} — Provably Fair USDT Casino`;
  }, [siteSettings.siteName]);

  const applySiteSettingsFromPayload = useCallback(
    (incoming?: SiteSettings | null, rc?: RainConfig | null) => {
      const next = incoming ?? rc?.siteSettings;
      if (next) {
        setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...next });
      }
    },
    []
  );

  const handleSetTheme = useCallback((nextTheme: ThemeMode) => {
    const applied = applyTheme(nextTheme);
    setTheme(applied);
    if (userRef.current) {
      void apiRequest('/api/profile/theme', {
        method: 'POST',
        body: JSON.stringify({ theme: applied }),
      }).catch(() => undefined);
    }
  }, []);

  const handleToggleTheme = useCallback(() => {
    const next: ThemeMode = themeRef.current === 'dark' ? 'light' : 'dark';
    handleSetTheme(next);
  }, [handleSetTheme]);

  const showRainJoinedNotification = useCallback(
    (info: {
      roundId: string;
      rainType?: 'balance' | 'wager';
      estimatedUsd: number;
      estimatedCrypto: number;
      currency: string;
    }) => {
      setRainToast(info);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setRainToast(null);
      }, 6500);
    },
    []
  );

  const syncWebSocketToken = useCallback((token: string | null) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && token) {
      ws.send(JSON.stringify({ type: 'auth', token }));
    }
  }, []);

  // Automatically restore Firebase Auth session directly against PostgreSQL
  const attemptAutoResume = useCallback(async (): Promise<ClientUser | null> => {
    if (explicitSignOutRef.current) return null;
    if (resumePromiseRef.current) {
      return await resumePromiseRef.current;
    }

    const runResume = async (): Promise<ClientUser | null> => {
      try {
        await waitForFirebaseAuthReady();
        const fbToken = await getCurrentFirebaseIdToken(false);
        if (!fbToken || !auth.currentUser) return null;

        const res = await apiRequest<{
          token: string;
          user: ClientUser;
          transactions?: TransactionRecord[];
        }>('/api/auth/firebase-resume', {
          method: 'POST',
          body: JSON.stringify({ idToken: fbToken }),
        });

        if (res.token && res.user) {
          setSessionToken(res.token);
          setUser(res.user);
          const txs = Array.isArray(res.transactions) ? res.transactions : [];
          setUserNotifications(buildUserNotificationsFromTxs(txs));

          if (res.user.theme && res.user.theme !== themeRef.current) {
            setTheme(applyTheme(res.user.theme));
          }

          syncWebSocketToken(res.token);
          return res.user;
        }
        return null;
      } catch (err) {
        console.error('Firebase session auto-resume failed:', err);
        return null;
      } finally {
        resumePromiseRef.current = null;
      }
    };

    const promise = runResume();
    resumePromiseRef.current = promise;
    return await promise;
  }, [syncWebSocketToken]);

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await apiRequest<{
        user: ClientUser | null;
        rainConfig: RainConfig;
        siteSettings?: SiteSettings;
        promoBanners?: PromoBannerConfig[];
        depositCurrencies?: DepositCurrencyConfig[];
        currentRainRound: RainRound | null;
        nextRainAt: number;
        rainHistory: RainRound[];
        currentWagerRainRound?: RainRound | null;
        nextWagerRainAt?: number;
        wagerRainHistory?: RainRound[];
        wagerRaces?: WagerRaceRecord[];
        chatMessages: ChatMessage[];
        pinnedChatMessage?: ChatMessage | null;
        coinDrops?: CoinDropRecord[];
        triviaDrops?: TriviaDropRecord[];
        ludoLobbies?: LudoLobbySummary[];
        activeLudoMatch?: ClientLudoMatch | null;
        recentBets: BetRecord[];
        onlineCount: number;
        serverBootId?: string;
      }>('/api/bootstrap');

      lastBootstrapAtRef.current = Date.now();
      if (res.serverBootId) {
        serverBootIdRef.current = res.serverBootId;
      }

      if (res.user) {
        setUser(res.user);
        if (res.user.theme && res.user.theme !== themeRef.current) {
          setTheme(applyTheme(res.user.theme));
        }
        void apiRequest<{ transactions: TransactionRecord[] }>('/api/wallet')
          .then((walletRes) => {
            if (Array.isArray(walletRes.transactions)) {
              setUserNotifications((prev) => {
                const existingIds = new Set(prev.map((n) => n.id));
                const derived = buildUserNotificationsFromTxs(walletRes.transactions);
                const merged = [...prev];
                for (const d of derived) {
                  if (!existingIds.has(d.id)) merged.push(d);
                }
                return merged.slice(0, 40);
              });
            }
          })
          .catch(() => undefined);
      } else {
        const resumed = await attemptAutoResume();
        if (resumed) {
          const retry = await apiRequest<{
            rainConfig: RainConfig;
            siteSettings?: SiteSettings;
            promoBanners?: PromoBannerConfig[];
            depositCurrencies?: DepositCurrencyConfig[];
            currentRainRound: RainRound | null;
            nextRainAt: number;
            rainHistory: RainRound[];
            currentWagerRainRound?: RainRound | null;
            nextWagerRainAt?: number;
            wagerRainHistory?: RainRound[];
            wagerRaces?: WagerRaceRecord[];
            chatMessages: ChatMessage[];
            pinnedChatMessage?: ChatMessage | null;
            coinDrops?: CoinDropRecord[];
            triviaDrops?: TriviaDropRecord[];
            ludoLobbies?: LudoLobbySummary[];
            activeLudoMatch?: ClientLudoMatch | null;
            recentBets: BetRecord[];
            onlineCount: number;
          }>('/api/bootstrap');
          setRainConfig(retry.rainConfig);
          applySiteSettingsFromPayload(retry.siteSettings, retry.rainConfig);
          if (Array.isArray(retry.promoBanners)) {
            setPromoBanners(retry.promoBanners);
          }
          if (Array.isArray(retry.depositCurrencies)) {
            setDepositCurrencies(retry.depositCurrencies);
          }
          setCurrentRainRound(retry.currentRainRound);
          setNextRainAt(retry.nextRainAt);
          setRainHistory(Array.isArray(retry.rainHistory) ? retry.rainHistory : []);
          if (retry.currentWagerRainRound !== undefined) {
            setCurrentWagerRainRound(retry.currentWagerRainRound);
          }
          if (typeof retry.nextWagerRainAt === 'number') {
            setNextWagerRainAt(retry.nextWagerRainAt);
          }
          if (Array.isArray(retry.wagerRainHistory)) {
            setWagerRainHistory(retry.wagerRainHistory);
          }
          if (Array.isArray(retry.wagerRaces)) {
            setWagerRaces(retry.wagerRaces);
          }
          setChatMessages(Array.isArray(retry.chatMessages) ? retry.chatMessages : []);
          setPinnedChatMessage(retry.pinnedChatMessage || null);
          if (Array.isArray(retry.coinDrops)) {
            setCoinDrops(retry.coinDrops);
          }
          if (Array.isArray(retry.triviaDrops)) {
            setTriviaDrops(retry.triviaDrops);
          }
          if (Array.isArray(retry.ludoLobbies)) {
            setLudoLobbies(retry.ludoLobbies);
          }
          if (retry.activeLudoMatch) {
            setLatestLudoMatch(retry.activeLudoMatch);
          }
          setRecentBets(Array.isArray(retry.recentBets) ? retry.recentBets : []);
          setOnlineCount(retry.onlineCount);
          return;
        }
      }

      setRainConfig(res.rainConfig);
      applySiteSettingsFromPayload(res.siteSettings, res.rainConfig);
      if (Array.isArray(res.promoBanners)) {
        setPromoBanners(res.promoBanners);
      }
      if (Array.isArray(res.depositCurrencies)) {
        setDepositCurrencies(res.depositCurrencies);
      }
      setCurrentRainRound(res.currentRainRound);
      setNextRainAt(res.nextRainAt);
      setRainHistory(Array.isArray(res.rainHistory) ? res.rainHistory : []);
      if (res.currentWagerRainRound !== undefined) {
        setCurrentWagerRainRound(res.currentWagerRainRound);
      }
      if (typeof res.nextWagerRainAt === 'number') {
        setNextWagerRainAt(res.nextWagerRainAt);
      }
      if (Array.isArray(res.wagerRainHistory)) {
        setWagerRainHistory(res.wagerRainHistory);
      }
      if (Array.isArray(res.wagerRaces)) {
        setWagerRaces(res.wagerRaces);
      }
      setChatMessages(Array.isArray(res.chatMessages) ? res.chatMessages : []);
      setPinnedChatMessage(res.pinnedChatMessage || null);
      if (Array.isArray(res.coinDrops)) {
        setCoinDrops(res.coinDrops);
      }
      if (Array.isArray(res.triviaDrops)) {
        setTriviaDrops(res.triviaDrops);
      }
      if (Array.isArray(res.ludoLobbies)) {
        setLudoLobbies(res.ludoLobbies);
      }
      if (res.activeLudoMatch) {
        setLatestLudoMatch(res.activeLudoMatch);
      }
      setRecentBets(Array.isArray(res.recentBets) ? res.recentBets : []);
      setOnlineCount(res.onlineCount);
    } catch (err) {
      console.error('Bootstrap error:', err);
    }
  }, [applySiteSettingsFromPayload, attemptAutoResume]);

  useEffect(() => {
    registerUnauthorizedResumeHandler(async () => {
      if (explicitSignOutRef.current) return false;
      const resumed = await attemptAutoResume();
      return Boolean(resumed);
    });
  }, [attemptAutoResume]);

  useEffect(() => {
    let active = true;
    void registerNotificationServiceWorker();

    const boot = async () => {
      await waitForFirebaseAuthReady();
      if (!active) return;
      await refreshBootstrap();

      if (active && !userRef.current && !explicitSignOutRef.current && auth.currentUser) {
        setTimeout(() => {
          if (active && !userRef.current && !explicitSignOutRef.current) {
            void attemptAutoResume().then((resumed) => {
              if (resumed) void refreshBootstrap();
            });
          }
        }, 1600);
      }
    };
    void boot();

    const unsubscribe = subscribeFirebaseAuth((fbUser) => {
      if (fbUser && !userRef.current && !explicitSignOutRef.current) {
        void attemptAutoResume().then((resumed) => {
          if (resumed) {
            void refreshBootstrap();
          }
        });
      }
    });

    const handleResumeTrigger = () => {
      if (document.visibilityState === 'hidden') return;
      if (!userRef.current && !explicitSignOutRef.current) {
        void attemptAutoResume().then((resumed) => {
          if (resumed) void refreshBootstrap();
        });
      } else if (Date.now() - lastBootstrapAtRef.current >= 15_000) {
        void refreshBootstrap();
      }
    };

    window.addEventListener('online', handleResumeTrigger);
    window.addEventListener('focus', handleResumeTrigger);
    document.addEventListener('visibilitychange', handleResumeTrigger);

    // Periodic safety sync when tab is visible or if a live rain timer crossed endsAt without a WS frame
    const syncGuardTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const balEnd = currentRainRoundRef.current?.status === 'LIVE' ? currentRainRoundRef.current.endsAt : 0;
      const wgrEnd = currentWagerRainRoundRef.current?.status === 'LIVE' ? currentWagerRainRoundRef.current.endsAt : 0;
      const expiredWaitingRollover =
        (balEnd > 0 && now > balEnd + 3500) || (wgrEnd > 0 && now > wgrEnd + 3500);
      const staleSync = now - lastBootstrapAtRef.current >= 60_000;
      if ((expiredWaitingRollover && now - lastBootstrapAtRef.current >= 8_000) || staleSync) {
        void refreshBootstrap();
      }
    }, 5_000);

    return () => {
      active = false;
      unsubscribe();
      clearInterval(syncGuardTimer);
      window.removeEventListener('online', handleResumeTrigger);
      window.removeEventListener('focus', handleResumeTrigger);
      document.removeEventListener('visibilitychange', handleResumeTrigger);
    };
  }, [refreshBootstrap, attemptAutoResume]);

  // WebSocket real-time synchronization
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const token = getSessionToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
        if (hasWsConnectedOnceRef.current) {
          void refreshBootstrap();
        }
        hasWsConnectedOnceRef.current = true;
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as { event: string; data: unknown };
          if (payload.event === 'init') {
            const d = payload.data as {
              onlineCount: number;
              rainConfig: RainConfig;
              siteSettings?: SiteSettings;
              promoBanners?: PromoBannerConfig[];
              depositCurrencies?: DepositCurrencyConfig[];
              currentRainRound: RainRound | null;
              nextRainAt: number;
              rainHistory: RainRound[];
              currentWagerRainRound?: RainRound | null;
              nextWagerRainAt?: number;
              wagerRainHistory?: RainRound[];
              wagerRaces?: WagerRaceRecord[];
              chatMessages: ChatMessage[];
              pinnedChatMessage?: ChatMessage | null;
              coinDrops?: CoinDropRecord[];
              triviaDrops?: TriviaDropRecord[];
              ludoLobbies?: LudoLobbySummary[];
              serverBootId?: string;
              recentBets: BetRecord[];
            };
            const bootChanged =
              Boolean(d.serverBootId) &&
              serverBootIdRef.current !== null &&
              serverBootIdRef.current !== d.serverBootId;
            if (d.serverBootId) {
              serverBootIdRef.current = d.serverBootId;
            }
            if (bootChanged) {
              void refreshBootstrap();
            }

            setOnlineCount(d.onlineCount);
            setRainConfig(d.rainConfig);
            applySiteSettingsFromPayload(d.siteSettings, d.rainConfig);
            if (Array.isArray(d.promoBanners) && d.promoBanners.length > 0) {
              setPromoBanners(d.promoBanners);
            }
            if (Array.isArray(d.depositCurrencies) && d.depositCurrencies.length > 0) {
              setDepositCurrencies(d.depositCurrencies);
            }
            setCurrentRainRound(d.currentRainRound);
            setNextRainAt(d.nextRainAt);
            setRainHistory(Array.isArray(d.rainHistory) ? d.rainHistory : []);
            if (d.currentWagerRainRound !== undefined) {
              setCurrentWagerRainRound(d.currentWagerRainRound);
            }
            if (typeof d.nextWagerRainAt === 'number') {
              setNextWagerRainAt(d.nextWagerRainAt);
            }
            if (Array.isArray(d.wagerRainHistory)) {
              setWagerRainHistory(d.wagerRainHistory);
            }
            if (Array.isArray(d.wagerRaces)) {
              setWagerRaces(d.wagerRaces);
            }
            setChatMessages(Array.isArray(d.chatMessages) ? d.chatMessages : []);
            setPinnedChatMessage(d.pinnedChatMessage || null);
            if (Array.isArray(d.coinDrops)) {
              setCoinDrops(d.coinDrops);
            }
            if (Array.isArray(d.triviaDrops)) {
              setTriviaDrops(d.triviaDrops);
            }
            if (Array.isArray(d.ludoLobbies)) {
              setLudoLobbies(d.ludoLobbies);
            }
            setRecentBets(Array.isArray(d.recentBets) ? d.recentBets : []);
          } else if (payload.event === 'presence:count') {
            const d = payload.data as { onlineCount: number };
            setOnlineCount(d.onlineCount);
          } else if (payload.event === 'chat:message') {
            const msg = payload.data as ChatMessage;
            setChatMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-149), msg]
            );
          } else if (payload.event === 'chat:pin') {
            const d = payload.data as { pinnedMessage: ChatMessage | null };
            setPinnedChatMessage(d.pinnedMessage || null);
          } else if (payload.event === 'chat:remove') {
            const d = payload.data as { messageId: string; pinnedMessage: ChatMessage | null };
            setChatMessages((prev) => prev.filter((m) => m.id !== d.messageId));
            setPinnedChatMessage(d.pinnedMessage || null);
          } else if (payload.event === 'chat:cleared') {
            setChatMessages([]);
            setPinnedChatMessage(null);
          } else if (payload.event === 'coindrop:updated') {
            if (Array.isArray(payload.data)) {
              setCoinDrops(payload.data as CoinDropRecord[]);
            }
          } else if (payload.event === 'trivia:updated') {
            if (Array.isArray(payload.data)) {
              setTriviaDrops(payload.data as TriviaDropRecord[]);
            }
          } else if (payload.event === 'wager_race:updated') {
            if (Array.isArray(payload.data)) {
              setWagerRaces(payload.data as WagerRaceRecord[]);
            }
          } else if (payload.event === 'ludo:lobbies') {
            if (Array.isArray(payload.data)) {
              setLudoLobbies(payload.data as LudoLobbySummary[]);
            }
          } else if (payload.event === 'ludo:match') {
            if (payload.data && typeof payload.data === 'object') {
              setLatestLudoMatch(payload.data as ClientLudoMatch);
            }
          } else if (payload.event === 'poker:lobbies' || payload.event === 'poker:table') {
            setPokerRefreshTick((t) => t + 1);
          } else if (payload.event === 'support:message') {
            const msg = payload.data as SupportMessage;
            setLatestSupportMessage(msg);
          } else if (payload.event === 'tx:notification') {
            const notif = payload.data as TxNotification;
            setUserNotifications((prev) =>
              prev.some((n) => n.id === notif.id)
                ? prev
                : [{ ...notif, read: false }, ...prev.slice(0, 39)]
            );
          } else if (payload.event === 'admin:tx_request') {
            const alert = payload.data as AdminTxRequestAlert;
            setAdminAlerts((prev) =>
              prev.some((a) => a.id === alert.id)
                ? prev
                : [{ ...alert, read: false }, ...prev.slice(0, 39)]
            );
            setAdminQueueTick((t) => t + 1);
            if (userRef.current?.isAdmin) {
              soundFX.rain();
              const actionLabel = alert.type === 'deposit' ? 'Deposit' : 'Withdrawal';
              void sendAdminPhoneNotification({
                title: `New ${actionLabel} Request ($${alert.amount.toFixed(2)} USDT)`,
                body: `${alert.username} requested a ${actionLabel.toLowerCase()} of $${alert.amount.toFixed(2)} USDT${alert.network ? ` (${alert.network})` : ''}. Tap to review in Admin Console.`,
                tag: `valence-tx-${alert.txId}`,
              });
            }
          } else if (payload.event === 'bet:new') {
            const bet = payload.data as BetRecord;
            setRecentBets((prev) =>
              prev.some((b) => b.id === bet.id) ? prev : [bet, ...prev.slice(0, 49)]
            );
          } else if (payload.event === 'rain:state') {
            const d = payload.data as {
              rainConfig: RainConfig;
              siteSettings?: SiteSettings;
              currentRainRound: RainRound | null;
              nextRainAt: number;
              rainHistory: RainRound[];
              currentWagerRainRound?: RainRound | null;
              nextWagerRainAt?: number;
              wagerRainHistory?: RainRound[];
            };
            setRainConfig(d.rainConfig);
            applySiteSettingsFromPayload(d.siteSettings, d.rainConfig);
            setCurrentRainRound(d.currentRainRound);
            setNextRainAt(d.nextRainAt);
            setRainHistory(d.rainHistory);
            if (d.currentWagerRainRound !== undefined) {
              setCurrentWagerRainRound(d.currentWagerRainRound);
            }
            if (typeof d.nextWagerRainAt === 'number') {
              setNextWagerRainAt(d.nextWagerRainAt);
            }
            if (Array.isArray(d.wagerRainHistory)) {
              setWagerRainHistory(d.wagerRainHistory);
            }
            const sig = `${d.currentRainRound?.roundId || ''}:${d.currentRainRound?.status || ''}|${d.currentWagerRainRound?.roundId || ''}:${d.currentWagerRainRound?.status || ''}`;
            const roundTransitioned = lastRainRoundSigRef.current !== '' && lastRainRoundSigRef.current !== sig;
            lastRainRoundSigRef.current = sig;
            if (roundTransitioned && (getSessionToken() || userRef.current)) {
              void refreshBootstrap();
            }
          } else if (payload.event === 'promos:updated') {
            if (Array.isArray(payload.data)) {
              setPromoBanners(payload.data as PromoBannerConfig[]);
            }
          } else if (payload.event === 'deposit_currencies:updated') {
            if (Array.isArray(payload.data)) {
              setDepositCurrencies(payload.data as DepositCurrencyConfig[]);
            }
          } else if (payload.event === 'rain:joined') {
            const d = payload.data as {
              roundId: string;
              rainType?: 'balance' | 'wager';
              estimatedUsd: number;
              estimatedCrypto: number;
              currency: string;
            };
            showRainJoinedNotification(d);
          } else if (payload.event === 'wallet:updated') {
            if (getSessionToken() || userRef.current) {
              void refreshBootstrap();
              setWalletRefreshTick((t) => t + 1);
            }
          } else if (payload.event === 'admin:wallet_queue') {
            setAdminQueueTick((t) => t + 1);
          } else if (payload.event === 'profile:updated') {
            const d = payload.data as {
              userId: string;
              username: string;
              avatarUrl: string | null;
            };
            const nextAvatar = d.avatarUrl || undefined;
            setChatMessages((prev) =>
              prev.map((m) =>
                m.userId === d.userId
                  ? {
                      ...m,
                      username: m.isAdmin ? m.username : d.username,
                      avatarUrl: nextAvatar,
                    }
                  : m
              )
            );
            setRecentBets((prev) =>
              prev.map((b) =>
                b.userId === d.userId
                  ? { ...b, username: d.username, avatarUrl: nextAvatar }
                  : b
              )
            );
            setUser((prev) => {
              if (prev && prev.id === d.userId) {
                return { ...prev, username: d.username, avatarUrl: nextAvatar };
              }
              return prev;
            });
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      wsRef.current?.close();
    };
  }, [applySiteSettingsFromPayload, refreshBootstrap, showRainJoinedNotification]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'auth', token: getSessionToken() }));
    }
  }, [user?.id]);

  const handleUserUpdate = useCallback((updated: ClientUser) => {
    setUser(updated);
  }, []);

  const handleAuthenticated = (
    authedUser: ClientUser,
    txs?: TransactionRecord[],
    savedTheme?: ThemeMode
  ) => {
    explicitSignOutRef.current = false;
    setUser(authedUser);
    if (txs && txs.length > 0) {
      setUserNotifications(buildUserNotificationsFromTxs(txs));
    }
    const targetTheme = savedTheme || authedUser.theme;
    if (targetTheme) {
      setTheme(applyTheme(targetTheme));
    }
    if (authedUser.isAdmin) {
      setSection('admin');
    }
  };

  const handleLogout = async () => {
    explicitSignOutRef.current = true;
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setSessionToken(null);
    setUser(null);
    setUserNotifications([]);
    setAdminAlerts([]);
    if (section === 'admin') {
      setSection('home');
    }
    await signOutFirebase();
  };

  const handleBetCompleted = (bet: BetRecord) => {
    setRecentBets((prev) => (prev.some((b) => b.id === bet.id) ? prev : [bet, ...prev.slice(0, 49)]));
  };

  const handleLaunchGame = useCallback((game: GameType) => {
    setActiveGame(game);
    setOpenedGameWindow(game);
  }, []);

  const openCashierModal = useCallback(
    (tab: 'deposit' | 'withdraw' = 'deposit', currencyId?: string) => {
      setCashierModal({ open: true, tab, currencyId });
    },
    []
  );

  const closeCashierModal = useCallback(() => {
    setCashierModal((prev) => ({ ...prev, open: false }));
  }, []);

  const handleOpenWalletCashier = (tab?: 'deposit' | 'withdraw') => {
    openCashierModal(tab ?? 'deposit');
  };

  const selectMobileQuickMenuItem = (
    destination: 'wallet' | 'profile' | 'originals' | 'pvp' | 'sports'
  ) => {
    setMobileQuickMenuOpen(false);
    if (destination === 'sports') {
      setSection('home');
      window.setTimeout(
        () =>
          document
            .getElementById('folder-sports-heading')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        0
      );
      return;
    }
    if (destination === 'pvp') {
      setActiveGame('ludo');
      setSection('games');
      return;
    }
    setSection(destination === 'originals' ? 'games' : destination);
  };

  const mobileQuickMenuItems: {
    id: 'wallet' | 'profile' | 'originals' | 'pvp' | 'sports';
    label: string;
    Icon: typeof Wallet;
  }[] = [
    { id: 'wallet', label: 'Wallet', Icon: Wallet },
    { id: 'profile', label: 'Profile', Icon: User },
    { id: 'originals', label: 'Originals', Icon: Gamepad2 },
    { id: 'pvp', label: 'PvP', Icon: Swords },
    { id: 'sports', label: 'Sports', Icon: Trophy },
  ];

  const liveWagerRacesCount = wagerRaces.filter((r) => r.status === 'LIVE').length;
  const liveRainWindowOpen = Boolean(
    (currentRainRound && currentRainRound.status === 'LIVE') ||
      (currentWagerRainRound && currentWagerRainRound.status === 'LIVE')
  );

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-[var(--valence-bg)] dark:bg-[#111113] text-stone-900 dark:text-stone-100 flex flex-col transition-colors duration-200">
      <StartupSplash siteName={siteSettings.siteName || 'HourDrop'} />
      {winterEffects && (
        <div className="winter-snow" aria-hidden="true">
          {Array.from({ length: 24 }, (_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index % 8) * -0.8}s`,
                animationDuration: `${7 + (index % 5)}s`,
                fontSize: `${10 + (index % 4) * 4}px`,
              }}
            >
              •
            </span>
          ))}
        </div>
      )}
      <div className="h-[3px] w-full valence-spectrum-bar shrink-0" />
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#161518]/95 backdrop-blur-md border-b border-stone-200 dark:border-amber-500/[0.14]">
        <div className="h-12 sm:h-14 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden p-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#1F1D22] border border-stone-200 dark:border-amber-500/[0.16] text-stone-700 dark:text-stone-200 cursor-pointer"
              aria-label="Open navigation sidebar"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSection('home')}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span className="w-8 h-8 rounded-xl bg-[#19191B] border border-amber-400/50 flex items-center justify-center shadow-[0_0_16px_-4px_rgba(245,158,11,0.45)] transition-transform duration-200 group-hover:scale-105 relative overflow-hidden shrink-0">
                <video
                  src="/assets/startup-animation.mp4"
                  autoPlay
                  muted
                  loop
                  playsInline
                  aria-label={`${siteSettings.siteName || 'HourDrop'} animated logo`}
                  className="w-full h-full object-cover"
                />
              </span>
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight bg-gradient-to-r from-red-600 via-amber-600 to-orange-500 dark:from-red-400 dark:via-amber-300 dark:to-orange-400 bg-clip-text text-transparent">
                {siteSettings.siteName || 'HourDrop'}
              </span>
            </button>
          </div>

          {user && (
            <div className="hidden xl:flex items-center justify-center min-w-0">
              <TopWalletBar
                user={user}
                selectedWallet={selectedWallet}
                onSelectWallet={setSelectedWallet}
                onOpenWallet={handleOpenWalletCashier}
              />
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setDesktopChatOpen((v) => !v)}
              className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                desktopChatOpen
                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-800 dark:text-amber-300'
                  : 'bg-stone-100 hover:bg-stone-200 dark:bg-[#1F1D22] dark:hover:bg-[#28252C] border-stone-200 dark:border-amber-500/[0.15] text-stone-700 dark:text-stone-300'
              }`}
              title={desktopChatOpen ? 'Hide live chat panel' : 'Show live chat panel'}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">{onlineCount}</span>
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <NotificationBell
                  isAdmin={user.isAdmin}
                  userNotifications={userNotifications}
                  adminAlerts={adminAlerts}
                  onMarkAllRead={() => {
                    setUserNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                    setAdminAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
                  }}
                  onGoToWallet={() => setSection('wallet')}
                  onGoToAdmin={() => setSection('admin')}
                />
                <div className="relative" ref={profileMenuRef}>
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((open) => !open)}
                    className="inline-flex items-center gap-2 px-2 sm:px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#1F1D22] dark:hover:bg-[#28252C] border border-stone-200 dark:border-amber-500/[0.15] text-xs font-medium text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer"
                    title="Open profile menu"
                    aria-label="Open profile menu"
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                  >
                    <PlayerAvatar
                      username={user.username}
                      avatarUrl={user.avatarUrl}
                      size="xs"
                      isAdmin={user.isAdmin}
                    />
                    <span className="hidden sm:inline max-w-[96px] truncate">{user.username}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  {profileMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Profile shortcuts"
                      className="absolute right-0 top-full mt-2 w-52 rounded-xl border border-stone-200 dark:border-amber-500/20 bg-white dark:bg-[#18171A] p-1.5 shadow-xl z-50 animate-fade-up"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setSection('wallet'); setProfileMenuOpen(false); }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#28252C]"
                      >
                        <Wallet className="w-4 h-4 text-amber-500" /> Wallet
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setSection('profile'); setProfileMenuOpen(false); }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#28252C]"
                      >
                        <Settings className="w-4 h-4 text-sky-500" /> Settings
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleToggleTheme}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#28252C]"
                      >
                        {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-indigo-500" />}
                        {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSection('profile');
                          setProfileMenuOpen(false);
                          window.setTimeout(() => document.getElementById('identity-verification')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#28252C]"
                      >
                        <ShieldCheck className="w-4 h-4 text-emerald-500" /> Verification
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSection('profile');
                          setProfileMenuOpen(false);
                          window.setTimeout(() => document.getElementById('account-statistics')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#28252C]"
                      >
                        <BarChart3 className="w-4 h-4 text-cyan-500" /> Statistics
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="p-2 rounded-lg bg-stone-100 hover:bg-red-50 dark:bg-[#1F1D22] dark:hover:bg-red-500/15 border border-stone-200 dark:border-amber-500/[0.15] text-stone-600 dark:text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-colors"
                  title={`Sign out (${user.username})`}
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-all"
              >
                Sign In
              </button>
            )}

          </div>
        </div>

        {user && (
          <div className="xl:hidden px-3 sm:px-5 pb-2 pt-1 border-t border-stone-200/70 dark:border-amber-500/[0.1]">
            <TopWalletBar
              user={user}
              selectedWallet={selectedWallet}
              onSelectWallet={setSelectedWallet}
              onOpenWallet={handleOpenWalletCashier}
              compact
            />
          </div>
        )}
      </header>

      {user && (
        <NotificationBar
          isAdmin={user.isAdmin}
          userNotifications={userNotifications}
          adminAlerts={adminAlerts}
          onDismissUserNotification={(id) =>
            setUserNotifications((prev) =>
              prev.map((n) => (n.id === id ? { ...n, read: true } : n))
            )
          }
          onDismissAdminAlert={(id) =>
            setAdminAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)))
          }
          onClearAll={() => {
            setUserNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            setAdminAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
          }}
          onGoToWallet={() => setSection('wallet')}
          onGoToAdmin={() => setSection('admin')}
        />
      )}

      {siteSettings.announcementEnabled && siteSettings.announcementText.trim() && (
        <div className="px-3 py-2 sm:px-5">
          <div
            className={`mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs shadow-sm ${
              siteSettings.announcementTone === 'amber'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-900 dark:text-amber-200'
                : siteSettings.announcementTone === 'rose'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-900 dark:text-rose-200'
                  : siteSettings.announcementTone === 'cyan'
                    ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-900 dark:text-cyan-200'
                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>{siteSettings.announcementText}</span>
            </div>
            {siteSettings.announcementCtaLabel.trim() &&
              siteSettings.announcementCtaTarget !== 'none' && (
                <button
                  type="button"
                  onClick={() => {
                    if (siteSettings.announcementCtaTarget === 'wallet') setSection('wallet');
                    else if (siteSettings.announcementCtaTarget === 'rain') setSection('rain');
                    else if (siteSettings.announcementCtaTarget === 'games') setSection('games');
                  }}
                  className="rounded-lg bg-slate-900/10 px-2.5 py-1 font-bold text-[11px] cursor-pointer transition-colors hover:bg-slate-900/20 dark:bg-white/10 dark:hover:bg-white/20"
                >
                  {siteSettings.announcementCtaLabel}
                </button>
              )}
          </div>
        </div>
      )}

      <div className="flex-1 flex min-w-0">
        <AppSidebar
          section={section}
          activeGame={activeGame}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          user={user}
          siteSettings={siteSettings}
          liveWagerRacesCount={liveWagerRacesCount}
          liveRainWindowOpen={liveRainWindowOpen}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSelectSection={setSection}
          onSelectGame={handleLaunchGame}
          onOpenFairness={() => {
            setInspectBet(null);
            setFairnessModalOpen(true);
          }}
          onOpenSupport={() => setPersonalChatOpen(true)}
          onRequireAuth={() => setAuthModalOpen(true)}
        />

        <main className="flex-1 min-w-0 p-3 sm:p-4 lg:p-5 pb-24 md:pb-10 max-w-[1440px] mx-auto w-full flex flex-col justify-between">
          <div>
            {siteSettings.maintenanceMode && (
              <div className="mb-4 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-amber-800 dark:text-amber-300">
                    Scheduled Platform Maintenance
                    {user?.isAdmin && ' — Admin Bypass Active'}
                  </div>
                  <p className="text-amber-900/90 dark:text-amber-200/90">
                    {siteSettings.maintenanceMessage ||
                      'Scheduled maintenance is underway. Wagering and cashier actions may be temporarily paused.'}
                  </p>
                </div>
              </div>
            )}

            {section === 'home' && (
              <HomeView
                user={user}
                siteSettings={siteSettings}
                promoBanners={promoBanners}
                chatMessages={chatMessages}
                pinnedChatMessage={pinnedChatMessage}
                coinDrops={coinDrops}
                triviaDrops={triviaDrops}
                rainConfig={rainConfig}
                currentRainRound={currentRainRound}
                nextRainAt={nextRainAt}
                currentWagerRainRound={currentWagerRainRound}
                nextWagerRainAt={nextWagerRainAt}
                wagerRaces={wagerRaces}
                onNavigateSection={setSection}
                onLaunchGame={handleLaunchGame}
                onOpenChat={() => setMobileChatOpen(true)}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {section === 'games' && (
              <GamesHub
                user={user}
                siteSettings={siteSettings}
                rates={rainConfig.rates}
                gameHouseEdges={rainConfig.gameHouseEdges}
                promoBanners={promoBanners}
                recentBets={recentBets}
                activeGame={activeGame}
                walletType={selectedWallet}
                onWalletTypeChange={setSelectedWallet}
                onSelectGame={setActiveGame}
                onLaunchGame={handleLaunchGame}
                onUserUpdate={handleUserUpdate}
                onBetCompleted={handleBetCompleted}
                onRequireAuth={() => setAuthModalOpen(true)}
                onNavigateSection={setSection}
                onOpenFairness={(bet) => {
                  setInspectBet(bet);
                  setFairnessModalOpen(true);
                }}
              />
            )}

            {section === 'rain' && (
              <RainView
                user={user}
                rainConfig={rainConfig}
                currentRainRound={currentRainRound}
                nextRainAt={nextRainAt}
                rainHistory={rainHistory}
                currentWagerRainRound={currentWagerRainRound}
                nextWagerRainAt={nextWagerRainAt}
                wagerRainHistory={wagerRainHistory}
                wagerRaces={wagerRaces}
                onUserUpdate={handleUserUpdate}
                onRoundUpdate={setCurrentRainRound}
                onWagerRoundUpdate={setCurrentWagerRainRound}
                onRainJoined={showRainJoinedNotification}
                onRequireAuth={() => setAuthModalOpen(true)}
                onGoToWallet={() => setSection('wallet')}
                onGoToGames={() => setSection('games')}
              />
            )}

            {section === 'wallet' && (
              <WalletView
                user={user}
                siteSettings={siteSettings}
                depositCurrencies={depositCurrencies}
                selectedWallet={selectedWallet}
                onOpenCashier={openCashierModal}
                onSelectWallet={setSelectedWallet}
                refreshTick={walletRefreshTick}
                onUserUpdate={handleUserUpdate}
                onDepositCurrenciesUpdated={setDepositCurrencies}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {section === 'profile' && (
              <ProfileView
                user={user}
                theme={theme}
                onThemeChange={handleSetTheme}
                onUserUpdate={handleUserUpdate}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}

            {section === 'security' && (
              <SecurityView
                user={user}
                onUserUpdate={handleUserUpdate}
                onRequireAuth={() => setAuthModalOpen(true)}
                onOpenFairness={() => {
                  setInspectBet(null);
                  setFairnessModalOpen(true);
                }}
              />
            )}

            {section === 'admin' && user?.isAdmin && (
              <AdminConsoleView
                queueRefreshTick={adminQueueTick}
                latestSupportMessage={latestSupportMessage}
                focusPersonalChatUserId={focusPersonalChatUserId}
                siteSettings={siteSettings}
                onConsumeFocusPersonalChat={() => setFocusPersonalChatUserId(null)}
                onConfigUpdated={setRainConfig}
                onSiteSettingsUpdated={setSiteSettings}
                onPromosUpdated={setPromoBanners}
                onDepositCurrenciesUpdated={setDepositCurrencies}
              />
            )}
          </div>

          <footer className="casino-footer mt-10">
            <div className="casino-footer-links">
              <div>
                <h2>Support</h2>
                <button type="button" onClick={() => setPersonalChatOpen(true)}>Help Center</button>
                <button type="button" onClick={() => setPersonalChatOpen(true)}>Live Support</button>
                <button type="button" onClick={() => setFairnessModalOpen(true)}>Provably Fair</button>
                <button type="button" onClick={() => setSection('security')}>SafeZone</button>
                <button type="button" onClick={() => setSection('security')}>Blog</button>
              </div>
              <div>
                <h2>Legal</h2>
                <button type="button" onClick={() => setSection('security')}>Terms of Service</button>
                <button type="button" onClick={() => setSection('security')}>Privacy Policy</button>
                <button type="button" onClick={() => setSection('security')}>Cookie Policy</button>
                <button type="button" onClick={() => setSection('security')}>AML Policy</button>
                <button type="button" onClick={() => setSection('security')}>Responsible Gaming</button>
              </div>
            </div>

            <div className="casino-currency-row" aria-label="Supported currencies">
              {[
                ['₿', 'bitcoin'], ['◆', 'ethereum'], ['₮', 'tether'], ['$', 'usd coin'],
                ['≋', 'solana'], ['BNB', 'binance coin'], ['TRX', 'tron'], ['Ł', 'litecoin'],
                ['Ð', 'dogecoin'], ['POL', 'polygon'],
              ].map(([symbol, label]) => (
                <span key={label} title={label} aria-label={label}>{symbol}</span>
              ))}
            </div>

            <div className="casino-payment-row" aria-label="Payment methods">
              <span className="payment-visa">VISA</span>
              <span className="payment-mastercard"><i /><i /></span>
              <span className="payment-apple">●Pay</span>
              <span className="payment-google">G Pay</span>
            </div>

            <div className="casino-trust-row">
              <div className="casino-provably-fair">
                <ShieldCheck aria-hidden="true" />
                <div>
                  <strong>Provably Fair</strong>
                  <span>{siteSettings.siteName || 'HourDrop'} Originals</span>
                </div>
              </div>
              <div className="casino-age-badge" aria-label="18 plus">18+</div>
            </div>

            <div className="casino-gamecheck">
              <div className="casino-gamecheck-qr" aria-label="Game check QR code">
                <i /><i /><i /><i /><i /><i /><i /><i /><i />
              </div>
              <div className="casino-gamecheck-copy">
                <strong>GAMECHECK</strong>
                <span>CLICK OR SCAN</span>
                <b>Member ID: {siteSettings.siteName?.slice(0, 3).toUpperCase() || 'HD'}-00381</b>
              </div>
            </div>

            <div className="casino-winter-panel">
              <Snowflake aria-hidden="true" />
              <div>
                <strong>Winter effects</strong>
                <span>Snow on the page and interface for the season.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={winterEffects}
                aria-label="Toggle winter effects"
                className={winterEffects ? 'is-on' : ''}
                onClick={() => setWinterEffects((enabled) => !enabled)}
              >
                <span />
              </button>
            </div>
          </footer>
        </main>

        <ChatSidebar
          user={user}
          siteSettings={siteSettings}
          onlineCount={onlineCount}
          messages={chatMessages}
          pinnedMessage={pinnedChatMessage}
          coinDrops={coinDrops}
          triviaDrops={triviaDrops}
          latestSupportMessage={latestSupportMessage}
          rainConfig={rainConfig}
          currentRainRound={currentRainRound}
          nextRainAt={nextRainAt}
          currentWagerRainRound={currentWagerRainRound}
          nextWagerRainAt={nextWagerRainAt}
          onUserUpdate={handleUserUpdate}
          onRoundUpdate={setCurrentRainRound}
          onWagerRoundUpdate={setCurrentWagerRainRound}
          onCoinDropsUpdated={setCoinDrops}
          onTriviaDropsUpdated={setTriviaDrops}
          onRainJoined={showRainJoinedNotification}
          onRequireAuth={() => setAuthModalOpen(true)}
          onGoToWallet={() => {
            setMobileChatOpen(false);
            setSection('wallet');
          }}
          onGoToGames={() => {
            setMobileChatOpen(false);
            setSection('games');
          }}
          onOpenAdminPersonalChat={(uid) => {
            if (!user?.isAdmin) return;
            setMobileChatOpen(false);
            setSection('admin');
            setFocusPersonalChatUserId(uid);
          }}
          mobileOpen={mobileChatOpen}
          onCloseMobile={() => setMobileChatOpen(false)}
          desktopOpen={desktopChatOpen}
          onToggleDesktop={() => setDesktopChatOpen((v) => !v)}
        />
      </div>

      {mobileQuickMenuOpen && (
        <div
          id="mobile-quick-menu"
          className="mobile-quick-menu animate-fade-up lg:hidden fixed bottom-[calc(env(safe-area-inset-bottom)+5.4rem)] left-3 right-3 z-50 grid grid-cols-5 gap-1 p-2"
          aria-label="Quick navigation"
        >
          {mobileQuickMenuItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectMobileQuickMenuItem(id)}
              className="mobile-quick-menu-item"
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        className="mobile-bottom-nav lg:hidden fixed bottom-[calc(env(safe-area-inset-bottom)+0.6rem)] left-3 right-3 z-40"
      >
        <div className="grid grid-cols-5 items-end h-[4.75rem] px-2">
          <button
            type="button"
            onClick={() => {
              setMobileQuickMenuOpen(false);
              setMobileSidebarOpen(true);
            }}
            aria-label="Open sidebar menu"
            className="mobile-bottom-nav-item"
          >
            <Menu className="w-5 h-5" />
            <span>Menu</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('home')}
            aria-current={section === 'home' ? 'page' : undefined}
            className={`mobile-bottom-nav-item ${section === 'home' ? 'is-active' : ''}`}
          >
            <Gamepad2 className="w-5 h-5" />
            <span>Casino</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileQuickMenuOpen((open) => !open)}
            aria-label="Open quick navigation"
            aria-expanded={mobileQuickMenuOpen}
            aria-controls="mobile-quick-menu"
            className={`mobile-brand-tab ${mobileQuickMenuOpen ? 'is-active' : ''}`}
          >
            <video
              src="/assets/startup-animation.mp4"
              autoPlay
              muted
              loop
              playsInline
              aria-hidden="true"
              draggable={false}
              className="mobile-brand-logo h-12 w-12 object-cover"
            />
            <span className="sr-only">Quick navigation</span>
          </button>
          <button
            type="button"
            onClick={() => selectMobileQuickMenuItem('sports')}
            className="mobile-bottom-nav-item"
          >
            <Trophy className="w-5 h-5" />
            <span>Sports</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileChatOpen(true)}
            className="mobile-bottom-nav-item"
          >
            <MessageSquare className="w-5 h-5 fill-current" />
            <span>Chat</span>
          </button>
        </div>
      </nav>

      {rainToast && (
        <div className="fixed bottom-5 left-5 z-50 max-w-sm bg-white dark:bg-[#18171A] border border-amber-500/50 dark:border-amber-400/50 shadow-2xl rounded-xl p-4 flex items-start gap-3 animate-fade-up">
          <div className="p-2 rounded-lg bg-gradient-to-br from-red-500/20 via-amber-500/20 to-orange-500/20 text-amber-600 dark:text-amber-400 shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 text-xs">
            <div className="font-semibold text-slate-900 dark:text-white">
              You Joined {rainToast.rainType === 'wager' ? 'Wager Rain' : 'Balance Rain'} ({rainToast.roundId})
            </div>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              Entry confirmed! Est. payout{' '}
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                {formatUsd(rainToast.estimatedUsd)}
              </span>{' '}
              ({rainToast.estimatedCrypto} {rainToast.currency}) will be credited when the timer
              ends.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRainToast(null)}
            className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-0.5 shrink-0 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {openedGameWindow && (
        <GameWindow
          game={openedGameWindow}
          user={user}
          siteSettings={siteSettings}
          rates={rainConfig.rates}
          gameHouseEdges={rainConfig.gameHouseEdges}
          walletType={selectedWallet}
          ludoLobbies={ludoLobbies}
          latestLudoMatch={latestLudoMatch}
          pokerRefreshTick={pokerRefreshTick}
          initialPokerJoinCode={initialPokerJoinCode}
          disableEscapeClose={authModalOpen || fairnessModalOpen}
          onWalletTypeChange={setSelectedWallet}
          onLobbiesUpdated={setLudoLobbies}
          onUserUpdate={handleUserUpdate}
          onBetCompleted={handleBetCompleted}
          onRequireAuth={() => setAuthModalOpen(true)}
          onOpenProvablyFair={(bet) => {
            setInspectBet(bet ?? null);
            setFairnessModalOpen(true);
          }}
          onClose={() => setOpenedGameWindow(null)}
        />
      )}

      {user && (
        <CashierModal
          open={cashierModal.open}
          onClose={closeCashierModal}
          user={user}
          siteSettings={siteSettings}
          depositCurrencies={depositCurrencies}
          initialTab={cashierModal.tab}
          initialCurrencyId={cashierModal.currencyId}
          onUserUpdate={handleUserUpdate}
          onWalletUpdated={() => setWalletRefreshTick((tick) => tick + 1)}
        />
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        registrationsOpen={siteSettings.registrationsOpen}
        siteName={siteSettings.siteName}
      />

      <ProvablyFairModal
        open={fairnessModalOpen}
        onClose={() => setFairnessModalOpen(false)}
        user={user}
        onUserUpdate={handleUserUpdate}
        inspectBet={inspectBet}
        onBetsUpdate={setRecentBets}
      />

      <PersonalChatBox
        user={user}
        latestSupportMessage={latestSupportMessage}
        liveSupportUrl={
          siteSettings.telegramUrl?.startsWith('https://')
            ? siteSettings.telegramUrl
            : 'https://t.me/Hourdrop'
        }
        open={personalChatOpen}
        onOpenChange={setPersonalChatOpen}
        onRequireAuth={() => setAuthModalOpen(true)}
      />

      <OfflineIndicator />
    </div>
  );
}
