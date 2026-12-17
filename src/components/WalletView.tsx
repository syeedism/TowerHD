import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  ChevronDown,
  CloudRain,
  Copy,
  ExternalLink,
  Gift,
  Headphones,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Ticket,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { WALLET_THEME_SPECS } from '../lib/walletTheme';
import type {
  ClientUser,
  DepositCurrencyConfig,
  SiteSettings,
  TransactionRecord,
  UsdtNetwork,
  WalletType,
} from '../types';
import { CurrencyBadge, formatCryptoAmount, formatUsd, NetworkLabel } from './CryptoIcon';
import { SmartBalanceIcon, WalletCurrencyMark } from './SmartBalanceIcon';

const DEFAULT_FALLBACK_USDT_ADDRESS = '0x9b2ebB098CF9dD0Cf0C461Ed50145864D960550c';

interface WalletViewProps {
  user: ClientUser | null;
  siteSettings?: SiteSettings;
  depositCurrencies?: DepositCurrencyConfig[];
  selectedWallet?: WalletType;
  refreshTick?: number;
  onOpenCashier?: (tab: 'deposit' | 'withdraw', currencyId?: string) => void;
  onSelectWallet?: (wallet: WalletType) => void;
  onUserUpdate: (u: ClientUser) => void;
  onDepositCurrenciesUpdated?: (currencies: DepositCurrencyConfig[]) => void;
  onRequireAuth: () => void;
}

export function WalletView({
  user,
  siteSettings,
  depositCurrencies = [],
  selectedWallet = 'main',
  refreshTick = 0,
  onOpenCashier,
  onSelectWallet,
  onUserUpdate,
  onDepositCurrenciesUpdated,
  onRequireAuth,
}: WalletViewProps) {
  const [activeDetailWallet, setActiveDetailWallet] = useState<WalletType>(selectedWallet);
  const [detailExpanded, setDetailExpanded] = useState(false);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkingTxId, setCheckingTxId] = useState<string | null>(null);
  const [pendingCheckMsg, setPendingCheckMsg] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    setActiveDetailWallet(selectedWallet);
  }, [selectedWallet]);

  // Build enabled deposit currencies (always falling back to default USDT ERC20 & BEP20)
  const fallbackDefaults: DepositCurrencyConfig[] = [
    {
      id: 'depcur_usdt_erc20',
      symbol: 'USDT',
      name: 'Tether USD',
      network: 'ERC20',
      address: user?.depositAddresses?.ERC20 || DEFAULT_FALLBACK_USDT_ADDRESS,
      usdRate: 1,
      minDepositUsd: 1,
      enabled: true,
      isDefault: true,
      createdAt: 0,
      updatedAt: 0,
    },
    {
      id: 'depcur_usdt_bep20',
      symbol: 'USDT',
      name: 'Tether USD',
      network: 'BEP20',
      address: user?.depositAddresses?.BEP20 || DEFAULT_FALLBACK_USDT_ADDRESS,
      usdRate: 1,
      minDepositUsd: 1,
      enabled: true,
      isDefault: true,
      createdAt: 0,
      updatedAt: 0,
    },
  ];
  const rawCurrencies = depositCurrencies.length > 0 ? depositCurrencies : fallbackDefaults;
  const enabledDepositCurrencies = rawCurrencies.filter((c) => c.enabled);

  // Active deposit currency shown in the wallet quick-address strip
  const [selectedCurrencyId, setSelectedCurrencyId] = useState<string>(
    () => enabledDepositCurrencies[0]?.id || 'depcur_usdt_erc20'
  );

  // Rain & Bonus wallet transfer states
  const [rainLoading, setRainLoading] = useState(false);
  const [rainTransferInput, setRainTransferInput] = useState('');
  const [rainMsg, setRainMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bonusLoading, setBonusLoading] = useState(false);
  const [bonusTransferInput, setBonusTransferInput] = useState('');
  const [bonusMsg, setBonusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Cash code redemption state
  const [cashCodeInput, setCashCodeInput] = useState('');
  const [cashCodeLoading, setCashCodeLoading] = useState(false);
  const [cashCodeMsg, setCashCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Improved Transaction History filters
  const [txTypeFilter, setTxTypeFilter] = useState<
    'all' | 'deposits' | 'withdrawals' | 'rain_bonus' | 'tips_games'
  >('all');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>(
    'all'
  );
  const [txSearch, setTxSearch] = useState('');
  const [showAllTx, setShowAllTx] = useState(false);
  const [copiedTxField, setCopiedTxField] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    apiRequest<{
      user: ClientUser;
      depositCurrencies?: DepositCurrencyConfig[];
      transactions: TransactionRecord[];
    }>('/api/wallet')
      .then((res) => {
        setTransactions(res.transactions);
        onUserUpdate(res.user);
        if (Array.isArray(res.depositCurrencies)) {
          onDepositCurrenciesUpdated?.(res.depositCurrencies);
        }
      })
      .catch(() => {});
  }, [user?.id, refreshTick]);

  const activeCurrency =
    enabledDepositCurrencies.find((c) => c.id === selectedCurrencyId) ||
    enabledDepositCurrencies[0] ||
    fallbackDefaults[0];

  useEffect(() => {
    if (
      enabledDepositCurrencies.length > 0 &&
      !enabledDepositCurrencies.some((c) => c.id === selectedCurrencyId)
    ) {
      setSelectedCurrencyId(enabledDepositCurrencies[0].id);
    }
  }, [enabledDepositCurrencies, selectedCurrencyId]);

  const resolveUserNetworkAddress = (network: UsdtNetwork): string => {
    const userAddr = user?.depositAddresses?.[network];
    if (
      userAddr &&
      userAddr.length >= 10 &&
      userAddr.toLowerCase() !== DEFAULT_FALLBACK_USDT_ADDRESS.toLowerCase() &&
      userAddr.toLowerCase() !== '0xb4699ce31109b39dc5c90c1e14d85dbaaeeefe87'
    ) {
      return userAddr;
    }
    const curMatch = enabledDepositCurrencies.find(
      (c) => c.symbol.toUpperCase() === 'USDT' && c.network === network
    );
    return curMatch?.address || DEFAULT_FALLBACK_USDT_ADDRESS;
  };

  const activeDepositAddress = (() => {
    if (!activeCurrency) return '';
    if (
      activeCurrency.symbol.toUpperCase() === 'USDT' &&
      (activeCurrency.network === 'ERC20' || activeCurrency.network === 'BEP20')
    ) {
      const userAddr = user?.depositAddresses?.[activeCurrency.network];
      if (
        userAddr &&
        userAddr.length >= 10 &&
        userAddr.toLowerCase() !== DEFAULT_FALLBACK_USDT_ADDRESS.toLowerCase() &&
        userAddr.toLowerCase() !== '0xb4699ce31109b39dc5c90c1e14d85dbaaeeefe87'
      ) {
        return userAddr;
      }
    }
    return activeCurrency.address || DEFAULT_FALLBACK_USDT_ADDRESS;
  })();

  if (!user) {
    return (
      <div className="wallet-mobile-login wallet-themed-surface border rounded-2xl p-5 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="wallet-theme-accent-icon w-12 h-12 rounded-2xl flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--wallet-accent)]">
              Your balance
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Wallet
            </h2>
          </div>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">
          Sign in to manage your Main Wallet (0x deposit wager), Rain Wallet, and Bonus Wallet
          independently on ERC20 and BEP20.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'main' as const, label: 'Main' },
            { id: 'rain' as const, label: 'Rain' },
            { id: 'bonus' as const, label: 'Bonus' },
          ].map(({ id, label }) => (
            <div
              key={label}
              className="min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/[0.08] dark:bg-[#111827]/70"
            >
              <WalletCurrencyMark walletType={id} size="md" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {label}
              </div>
              <div className="mt-1 font-mono text-sm text-slate-500 dark:text-slate-400">••••</div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="wallet-theme-action w-full rounded-xl px-5 py-3 text-sm font-bold transition-[filter] hover:brightness-110"
        >
          Sign In to Open Wallet
        </button>
      </div>
    );
  }

  const copyValue = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const copyActiveAddress = () => {
    if (!activeDepositAddress || !activeCurrency) return;
    copyValue(activeCurrency.id, activeDepositAddress);
  };

  const jumpToCashier = (tab: 'deposit' | 'withdraw', cur?: DepositCurrencyConfig) => {
    if (cur) {
      setSelectedCurrencyId(cur.id);
    }
    onOpenCashier?.(tab, cur?.id);
  };

  const handleWalletCardClick = (walletId: WalletType) => {
    if (activeDetailWallet === walletId && detailExpanded) {
      setDetailExpanded(false);
    } else {
      setActiveDetailWallet(walletId);
      setDetailExpanded(true);
    }
    onSelectWallet?.(walletId);
  };

  const handleCheckDepositOnchain = async (txId: string) => {
    setCheckingTxId(txId);
    try {
      const res = await apiRequest<{
        approved: boolean;
        alreadyApproved?: boolean;
        matchedTxHash?: string;
        reason?: string;
        user: ClientUser;
        transactions: TransactionRecord[];
      }>(`/api/wallet/deposits/${encodeURIComponent(txId)}/check-onchain`, {
        method: 'POST',
      });
      onUserUpdate(res.user);
      setTransactions(res.transactions);
      setPendingCheckMsg((prev) => ({
        ...prev,
        [txId]: {
          ok: res.approved,
          text: res.approved
            ? `Verified & approved!${res.matchedTxHash ? ` TX ${res.matchedTxHash.slice(0, 12)}...` : ''}`
            : res.reason || 'Not confirmed on-chain yet. Auto-scanning continues every 20s.',
        },
      }));
    } catch (err) {
      setPendingCheckMsg((prev) => ({
        ...prev,
        [txId]: {
          ok: false,
          text: err instanceof Error ? err.message : 'On-chain check failed.',
        },
      }));
    } finally {
      setCheckingTxId(null);
    }
  };

  const handleTransferRain = async (customAmount?: number) => {
    setRainMsg(null);
    setRainLoading(true);
    try {
      const parsed =
        typeof customAmount === 'number'
          ? customAmount
          : rainTransferInput.trim()
          ? Number(rainTransferInput)
          : undefined;
      const res = await apiRequest<{
        user: ClientUser;
        transactions: TransactionRecord[];
      }>('/api/wallet/transfer-rain', {
        method: 'POST',
        body: parsed !== undefined ? JSON.stringify({ amount: parsed }) : undefined,
      });
      onUserUpdate(res.user);
      setTransactions(res.transactions);
      setRainTransferInput('');
      setRainMsg({
        ok: true,
        text: 'Unlocked Rain Wallet funds transferred to Main Wallet.',
      });
    } catch (err) {
      setRainMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to move Rain Wallet funds.',
      });
    } finally {
      setRainLoading(false);
    }
  };

  const handleTransferBonus = async (customAmount?: number) => {
    setBonusMsg(null);
    setBonusLoading(true);
    try {
      const parsed =
        typeof customAmount === 'number'
          ? customAmount
          : bonusTransferInput.trim()
          ? Number(bonusTransferInput)
          : undefined;
      const res = await apiRequest<{
        user: ClientUser;
        transactions: TransactionRecord[];
      }>('/api/wallet/transfer-bonus', {
        method: 'POST',
        body: parsed !== undefined ? JSON.stringify({ amount: parsed }) : undefined,
      });
      onUserUpdate(res.user);
      setTransactions(res.transactions);
      setBonusTransferInput('');
      setBonusMsg({
        ok: true,
        text: 'Unlocked Bonus Wallet funds transferred to Main Wallet.',
      });
    } catch (err) {
      setBonusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to move Bonus Wallet funds.',
      });
    } finally {
      setBonusLoading(false);
    }
  };

  const handleRedeemCashCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cashCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    setCashCodeMsg(null);
    setCashCodeLoading(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        claimed: {
          code: string;
          amountUsdt: number;
          wagerMultiplier: number;
          wagerRequiredUsd: number;
          walletType: 'main' | 'bonus';
        };
        user: ClientUser;
      }>('/api/cash-codes/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: cleaned }),
      });
      onUserUpdate(res.user);
      setCashCodeInput('');
      setCashCodeMsg({
        ok: true,
        text:
          res.claimed.walletType === 'main'
            ? `Redeemed ${res.claimed.code}: +${res.claimed.amountUsdt.toFixed(2)} USDT credited to Main Wallet (0x wager).`
            : `Redeemed ${res.claimed.code}: +${res.claimed.amountUsdt.toFixed(2)} USDT credited to Bonus Wallet (${res.claimed.wagerMultiplier}x = $${res.claimed.wagerRequiredUsd.toFixed(2)} wager @ >= 1.20x).`,
      });
      try {
        const walletRes = await apiRequest<{
          user: ClientUser;
          transactions: TransactionRecord[];
        }>('/api/wallet');
        setTransactions(walletRes.transactions);
        onUserUpdate(walletRes.user);
      } catch {
        // Wallet already updated from redeem response
      }
    } catch (err) {
      setCashCodeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to redeem cash code.',
      });
    } finally {
      setCashCodeLoading(false);
    }
  };

  const mainUsdt = user.balances.USDT || 0;
  const rainUsdt = user.rainBalanceUsdt || 0;
  const bonusUsdt = user.bonusBalanceUsdt || 0;
  const rainWagerLeft = Math.max(0, user.rainWagerRemainingUsd || 0);
  const rainTarget = Math.max(user.rainWagerTargetUsd || 0, rainWagerLeft);
  const rainDone = Math.max(0, rainTarget - rainWagerLeft);
  const rainPct =
    rainTarget > 0 ? Math.min(100, (rainDone / rainTarget) * 100) : rainUsdt > 0.0001 ? 100 : 0;

  const bonusWagerLeft = Math.max(0, user.bonusWagerRemainingUsd || 0);
  const bonusTarget = Math.max(user.bonusWagerTargetUsd || 0, bonusWagerLeft);
  const bonusDone = Math.max(0, bonusTarget - bonusWagerLeft);
  const bonusPct =
    bonusTarget > 0 ? Math.min(100, (bonusDone / bonusTarget) * 100) : bonusUsdt > 0.0001 ? 100 : 0;

  const canTransferRain = rainUsdt > 0.0001 && rainWagerLeft <= 0.005;
  const canTransferBonus = bonusUsdt > 0.0001 && bonusWagerLeft <= 0.005;
  const activeWalletBalance =
    selectedWallet === 'rain' ? rainUsdt : selectedWallet === 'bonus' ? bonusUsdt : mainUsdt;

  const erc20Addr = resolveUserNetworkAddress('ERC20');
  const bep20Addr = resolveUserNetworkAddress('BEP20');

  const walletCards: {
    id: WalletType;
    title: string;
    subtitle: string;
    balance: number;
    progressPct: number;
    tag: string;
    themeLabel: string;
    cardBorderActive: string;
    labelText: string;
    balanceText: string;
    pillClass: string;
    hintLine: string;
  }[] = [
    {
      id: 'main',
      title: 'Main Wallet',
      subtitle: 'ERC20 / BEP20 · Instant Withdraw',
      balance: mainUsdt,
      progressPct: 100,
      tag: '0x WAGER',
      themeLabel: WALLET_THEME_SPECS.main.tag,
      cardBorderActive:
        'border-amber-500 ring-2 ring-amber-500/20 shadow-[0_12px_28px_-14px_rgba(245,158,11,0.5)]',
      labelText: 'text-amber-700 dark:text-amber-300',
      balanceText: 'text-stone-950 dark:text-white',
      pillClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
      hintLine: 'Zero playthrough on deposits · Withdraw anytime',
    },
    {
      id: 'rain',
      title: 'Rain Wallet',
      subtitle: 'Hourly Rainbot & Chat Drops',
      balance: rainUsdt,
      progressPct: rainPct,
      tag: rainWagerLeft > 0.005 ? `${rainPct.toFixed(0)}% WAGER` : 'UNLOCKED',
      themeLabel: WALLET_THEME_SPECS.rain.tag,
      cardBorderActive:
        'border-sky-500 ring-2 ring-sky-500/20 shadow-[0_12px_28px_-14px_rgba(14,165,233,0.5)]',
      labelText: 'text-sky-700 dark:text-sky-300',
      balanceText: 'text-sky-900 dark:text-sky-100',
      pillClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/35',
      hintLine:
        rainWagerLeft > 0.005
          ? `${formatUsd(rainWagerLeft)} wager left to unlock transfer`
          : 'Ready to transfer to Main Wallet',
    },
    {
      id: 'bonus',
      title: 'Bonus Wallet',
      subtitle: 'Cash Codes & Promo Rewards',
      balance: bonusUsdt,
      progressPct: bonusPct,
      tag: bonusWagerLeft > 0.005 ? `${bonusPct.toFixed(0)}% WAGER` : 'UNLOCKED',
      themeLabel: WALLET_THEME_SPECS.bonus.tag,
      cardBorderActive:
        'border-rose-500 ring-2 ring-rose-500/20 shadow-[0_12px_28px_-14px_rgba(244,63,94,0.5)]',
      labelText: 'text-rose-700 dark:text-rose-300',
      balanceText: 'text-rose-900 dark:text-rose-100',
      pillClass: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/35',
      hintLine:
        bonusWagerLeft > 0.005
          ? `${formatUsd(bonusWagerLeft)} wager left to unlock transfer`
          : 'Ready to transfer to Main Wallet',
    },
  ];

  const activeThemeSpec = WALLET_THEME_SPECS[selectedWallet] || WALLET_THEME_SPECS.main;
  const activeDetailCard =
    walletCards.find((w) => w.id === activeDetailWallet) || walletCards[0];

  return (
    <div className="space-y-5 animate-fade-up">
      {/* 1. Wallet overview header */}
      <section
        aria-label="Wallet overview"
        className="wallet-mobile-overview wallet-themed-surface border rounded-2xl p-4 sm:p-5 shadow-sm"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <SmartBalanceIcon
              walletType={selectedWallet}
              balance={
                selectedWallet === 'rain'
                  ? rainUsdt
                  : selectedWallet === 'bonus'
                    ? bonusUsdt
                    : mainUsdt
              }
              progressPct={
                selectedWallet === 'rain' ? rainPct : selectedWallet === 'bonus' ? bonusPct : 100
              }
              size="lg"
              active
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] font-bold text-[var(--wallet-accent)]">
                  Wallet overview
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-[var(--wallet-accent-soft)] border border-[var(--wallet-border)] text-[var(--wallet-accent)]">
                  <Palette className="w-3 h-3 shrink-0" />
                  <span>{activeThemeSpec.tag}</span>
                </span>
              </div>
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Your Wallets
              </h1>
              <button
                type="button"
                onClick={() =>
                  handleWalletCardClick(
                    activeDetailWallet === selectedWallet ? activeDetailWallet : selectedWallet
                  )
                }
                aria-expanded={detailExpanded && activeDetailWallet === selectedWallet}
                className="wallet-overview-balance group w-full text-left cursor-pointer rounded-xl -mx-1 px-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wallet-accent)]"
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                  {WALLET_THEME_SPECS[selectedWallet].tag} balance
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                    {formatUsd(activeWalletBalance)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
                      detailExpanded && activeDetailWallet === selectedWallet ? 'rotate-180' : ''
                    }`}
                  />
                </span>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Tap to {detailExpanded && activeDetailWallet === selectedWallet ? 'hide' : 'show'} wallet details, or switch wallets below.
                </span>
              </button>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 items-center gap-2 shrink-0 sm:flex sm:w-auto">
            <button
              type="button"
              onClick={() => jumpToCashier('deposit')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              onClick={() => jumpToCashier('withdraw')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#111113] dark:hover:bg-white/[0.08] border border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-slate-200 font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpFromLine className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>Withdraw</span>
            </button>
          </div>
        </div>

        {/* Quick Network / Currency Strip inside Separate Deposit Bar */}
        {siteSettings?.depositsEnabled !== false && enabledDepositCurrencies.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/80 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:w-auto lg:flex-wrap lg:overflow-visible">
              {enabledDepositCurrencies.map((cur) => {
                const isSelected = cur.id === activeCurrency?.id;
                return (
                  <button
                    key={cur.id}
                    type="button"
                    onClick={() => jumpToCashier('deposit', cur)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[var(--wallet-accent-soft)] border-[var(--wallet-border)] text-slate-900 dark:text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-[#111113] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                    }`}
                  >
                    <CurrencyBadge symbol={cur.symbol} size="sm" />
                    <span>
                      {cur.symbol} · {cur.network}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeDepositAddress && activeCurrency && (
              <div className="flex w-full items-center gap-2 bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-1.5 min-w-0 lg:w-auto">
                <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 shrink-0">
                  {activeCurrency.network} Addr:
                </span>
                <span className="flex-1 min-w-0 text-[11px] font-mono text-slate-800 dark:text-slate-200 truncate lg:max-w-[260px]">
                  {activeDepositAddress}
                </span>
                <button
                  type="button"
                  onClick={copyActiveAddress}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--wallet-accent-soft)] text-[10.5px] font-mono font-semibold text-[var(--wallet-accent)] hover:brightness-110 cursor-pointer shrink-0"
                >
                  {copiedKey === activeCurrency.id ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. 3 Clickable Currency Wallets (Smaller Wallet Icons + Bigger Smart Animated Balance Icon) */}
      <div className="wallet-card-grid grid grid-cols-1 lg:grid-cols-3 gap-4">
        {walletCards.map((card) => {
          const isInspected = detailExpanded && activeDetailWallet === card.id;
          const isThemeActive = selectedWallet === card.id;

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleWalletCardClick(card.id)}
              aria-pressed={isThemeActive}
              aria-expanded={isInspected}
              title={`Activate ${card.title} theme and view wallet details`}
              className={`text-left wallet-themed-surface border rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-3 transition-all duration-200 cursor-pointer valence-card-hover ${
                isInspected || isThemeActive
                  ? card.cardBorderActive
                  : 'border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/25'
              }`}
            >
              {/* Header row with SMALLER wallet icon */}
              <div className="flex items-center justify-between gap-2 w-full">
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight ${card.labelText}`}
                >
                  <WalletCurrencyMark walletType={card.id} />
                  <span>{card.title}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold whitespace-nowrap shrink-0 ${card.pillClass}`}
                >
                  {card.tag}
                </span>
              </div>

              {/* Main row with BIGGER Smart Animated Balance Icon + Balance */}
              <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 w-full">
                <SmartBalanceIcon
                  walletType={card.id}
                  balance={card.balance}
                  progressPct={card.progressPct}
                  size="lg"
                  active={isThemeActive || isInspected}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xl sm:text-[26px] font-mono tabular-nums font-extrabold truncate leading-tight ${card.balanceText}`}
                  >
                    {formatCryptoAmount(card.balance)}{' '}
                    <span className="text-xs font-semibold opacity-75">USDT</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    ≈ {formatUsd(card.balance)} USD · {card.subtitle}
                  </div>
                </div>
              </div>

              {/* Footer hint & click-to-inspect indicator */}
              <div className="pt-2.5 border-t border-slate-200/75 dark:border-white/[0.08] flex items-center justify-between gap-2 w-full text-[11px]">
                <span className="text-slate-600 dark:text-slate-400 truncate">
                  {card.hintLine}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono font-semibold shrink-0 ${card.labelText}`}
                >
                  <span>{isInspected ? 'Inside Open' : 'View Details'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isInspected ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Expandable Wallet Inside-Detail Panel (Shown when user clicks any wallet) */}
      {detailExpanded && (
        <section
          key={activeDetailWallet}
          aria-label={`${activeDetailCard.title} Inside Details`}
          className="animate-wallet-detail-in wallet-themed-surface border rounded-2xl p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center gap-4 min-w-0">
              <SmartBalanceIcon
                walletType={activeDetailWallet}
                balance={activeDetailCard.balance}
                progressPct={activeDetailCard.progressPct}
                size="xl"
                active
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-bold uppercase ${activeDetailCard.labelText}`}
                  >
                    <WalletCurrencyMark walletType={activeDetailWallet} />
                    <span>{activeDetailCard.title} · Inside Details</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-[var(--wallet-accent-soft)] border border-[var(--wallet-border)] text-[var(--wallet-accent)]">
                    Active Theme: {WALLET_THEME_SPECS[activeDetailWallet].tag}
                  </span>
                </div>
                <div className="text-2xl sm:text-3xl font-mono tabular-nums font-extrabold text-slate-900 dark:text-white">
                  {formatCryptoAmount(activeDetailCard.balance)} USDT{' '}
                  <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                    ({formatUsd(activeDetailCard.balance)} USD)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {walletCards.map((tabCard) => {
                const active = activeDetailWallet === tabCard.id;
                return (
                  <button
                    key={tabCard.id}
                    type="button"
                    onClick={() => {
                      setActiveDetailWallet(tabCard.id);
                      onSelectWallet?.(tabCard.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? `${tabCard.pillClass}`
                        : 'bg-slate-50 dark:bg-[#111113] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <WalletCurrencyMark walletType={tabCard.id} />
                    <span>{tabCard.title.replace(' Wallet', '')}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wallet-Specific Inside Details */}
          {activeDetailWallet === 'main' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Main Vault Policy</span>
                  </span>
                  <span className="text-[11px] font-mono font-bold text-amber-600 dark:text-amber-400">
                    0x WAGER
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Deposited funds carry zero wagering requirement and remain unlocked for instant
                  withdrawal on ERC20 or BEP20. Winning bets played from Main Wallet credit straight
                  here.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => jumpToCashier('deposit')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-stone-950 font-bold text-xs cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>Deposit to Main</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToCashier('withdraw')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer"
                  >
                    <ArrowUpFromLine className="w-3.5 h-3.5" />
                    <span>Withdraw Main</span>
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Assigned USDT Receiving Addresses
                </div>
                {(['ERC20', 'BEP20'] as UsdtNetwork[]).map((net) => {
                  const addr = net === 'ERC20' ? erc20Addr : bep20Addr;
                  const cKey = `detail_${net}`;
                  return (
                    <div
                      key={net}
                      className="flex items-center justify-between gap-2 bg-white dark:bg-[#18171A] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                          USDT · <NetworkLabel network={net} />
                        </div>
                        <div className="text-xs font-mono text-slate-800 dark:text-slate-200 truncate">
                          {addr}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue(cKey, addr)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/15 text-[10.5px] font-mono font-semibold text-amber-700 dark:text-amber-300 cursor-pointer shrink-0"
                      >
                        {copiedKey === cKey ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeDetailWallet === 'rain' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400 font-medium">
                    Wager Requirement (≥1.20x Odds)
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      rainWagerLeft > 0.005
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {rainWagerLeft > 0.005
                      ? `${formatUsd(rainWagerLeft)} left`
                      : 'Completed (Unlocked)'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>
                      {formatUsd(rainDone)} / {formatUsd(rainTarget)} wagered
                    </span>
                    <span className="font-bold text-sky-600 dark:text-sky-400">
                      {rainPct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        rainPct >= 100 ? 'bg-amber-400' : 'bg-sky-500'
                      }`}
                      style={{ width: `${rainPct}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Hourly Rainbot &amp; bot chat rains land here without locking your Main Wallet.
                  Play with Rain Wallet selected in any game to clear wagering, then move unlocked
                  USDT to Main Wallet.
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Transfer Unlocked Rain Funds to Main Wallet
                </div>
                {rainMsg && (
                  <div
                    className={`text-[11px] font-mono ${
                      rainMsg.ok ? 'text-sky-600 dark:text-sky-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {rainMsg.text}
                  </div>
                )}
                {canTransferRain ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="any"
                        min="0.0001"
                        max={rainUsdt}
                        value={rainTransferInput}
                        onChange={(e) => setRainTransferInput(e.target.value)}
                        placeholder={`Amount (Max ${formatCryptoAmount(rainUsdt)})`}
                        className="flex-1 min-w-0 bg-white dark:bg-[#18171A] border border-slate-300 dark:border-white/[0.1] rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => setRainTransferInput(formatCryptoAmount(rainUsdt * 0.5))}
                        className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#18171A] dark:hover:bg-white/10 border border-slate-300 dark:border-white/[0.1] text-[10px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer shrink-0"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => setRainTransferInput(formatCryptoAmount(rainUsdt))}
                        className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#18171A] dark:hover:bg-white/10 border border-slate-300 dark:border-white/[0.1] text-[10px] font-mono text-sky-700 dark:text-sky-300 cursor-pointer shrink-0"
                      >
                        Max
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={rainLoading}
                      onClick={() => void handleTransferRain()}
                      className="w-full py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <span>
                        {rainLoading
                          ? 'Transferring...'
                          : rainTransferInput.trim()
                            ? `Transfer ${rainTransferInput.trim()} USDT to Main`
                            : `Transfer All (${formatCryptoAmount(rainUsdt)} USDT) to Main`}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-3 rounded-lg bg-slate-100 dark:bg-[#18171A] border border-slate-200 dark:border-white/[0.1] text-slate-500 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <span>
                        {rainUsdt > 0.0001
                          ? `Transfer Locked · ${formatUsd(rainWagerLeft)} Wager Left`
                          : 'No Rain Balance Available'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-50" />
                    </button>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Rain Wallet is active across games while selected — complete remaining wager on
                      ≥1.20x payouts to unlock instant transfer.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeDetailWallet === 'bonus' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400 font-medium">
                    Wager Requirement (≥1.20x Odds)
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      bonusWagerLeft > 0.005
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {bonusWagerLeft > 0.005
                      ? `${formatUsd(bonusWagerLeft)} left`
                      : 'Completed (Unlocked)'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>
                      {formatUsd(bonusDone)} / {formatUsd(bonusTarget)} wagered
                    </span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {bonusPct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        bonusPct >= 100 ? 'bg-amber-400' : 'bg-rose-500'
                      }`}
                      style={{ width: `${bonusPct}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Admin promo drops and wager-locked cash codes settle here cleanly apart from your
                  Main Wallet. Clear the playthrough requirement on ≥1.20x bets to transfer out.
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Transfer Unlocked Bonus Funds to Main Wallet
                </div>
                {bonusMsg && (
                  <div
                    className={`text-[11px] font-mono ${
                      bonusMsg.ok
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {bonusMsg.text}
                  </div>
                )}
                {canTransferBonus ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="any"
                        min="0.0001"
                        max={bonusUsdt}
                        value={bonusTransferInput}
                        onChange={(e) => setBonusTransferInput(e.target.value)}
                        placeholder={`Amount (Max ${formatCryptoAmount(bonusUsdt)})`}
                        className="flex-1 min-w-0 bg-white dark:bg-[#18171A] border border-slate-300 dark:border-white/[0.1] rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
                      />
                      <button
                        type="button"
                        onClick={() => setBonusTransferInput(formatCryptoAmount(bonusUsdt * 0.5))}
                        className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#18171A] dark:hover:bg-white/10 border border-slate-300 dark:border-white/[0.1] text-[10px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer shrink-0"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => setBonusTransferInput(formatCryptoAmount(bonusUsdt))}
                        className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 dark:bg-[#18171A] dark:hover:bg-white/10 border border-slate-300 dark:border-white/[0.1] text-[10px] font-mono text-rose-700 dark:text-rose-300 cursor-pointer shrink-0"
                      >
                        Max
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={bonusLoading}
                      onClick={() => void handleTransferBonus()}
                      className="w-full py-2.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <span>
                        {bonusLoading
                          ? 'Transferring...'
                          : bonusTransferInput.trim()
                            ? `Transfer ${bonusTransferInput.trim()} USDT to Main`
                            : `Transfer All (${formatCryptoAmount(bonusUsdt)} USDT) to Main`}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-3 rounded-lg bg-slate-100 dark:bg-[#18171A] border border-slate-200 dark:border-white/[0.1] text-slate-500 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <span>
                        {bonusUsdt > 0.0001
                          ? `Transfer Locked · ${formatUsd(bonusWagerLeft)} Wager Left`
                          : 'No Bonus Balance Available'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-50" />
                    </button>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Redeem a promo cash code below or wait for admin bonus drops.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Redeem Admin Cash Code */}
      <div className="wallet-themed-surface border rounded-xl p-4 sm:p-5">
        {siteSettings?.cashCodesEnabled === false ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Ticket className="w-4 h-4 text-amber-500" />
              <span>Cash Code Redemption Paused</span>
            </div>
            <span>Admin has temporarily paused Cash Code redemptions.</span>
          </div>
        ) : (
          <form
            onSubmit={handleRedeemCashCode}
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Ticket className="w-4 h-4 text-yellow-500 dark:text-yellow-400" />
                <span>Redeem Cash Code</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Enter an Admin cash code shared in chat or promos. No-wager codes credit your Main
                Wallet (0x); wager-required codes credit your Bonus Wallet.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[380px]">
              <input
                type="text"
                maxLength={32}
                value={cashCodeInput}
                onChange={(e) => setCashCodeInput(e.target.value.toUpperCase())}
                placeholder="ENTER CASH CODE (E.G. VAL-DROP)"
                className="flex-1 bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-white/[0.12] rounded-lg px-3.5 py-2.5 text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-white focus:outline-none focus:border-yellow-400"
              />
              <button
                type="submit"
                disabled={cashCodeLoading || !cashCodeInput.trim()}
                className="px-4 py-2.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {cashCodeLoading ? 'Redeeming...' : 'Redeem Code'}
              </button>
            </div>
          </form>
        )}
        {cashCodeMsg && (
          <div
            className={`mt-3 text-xs font-mono ${
              cashCodeMsg.ok ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {cashCodeMsg.text}
          </div>
        )}
      </div>

      {/* Cashier Live Support */}
      <div className="bg-gradient-to-r from-amber-50 via-orange-50/70 to-red-50/60 dark:from-[#1B1715] dark:via-[#1E1917] dark:to-[#221918] border border-amber-300/60 dark:border-amber-500/25 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Headphones className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Need Help with a Deposit or Withdrawal?
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Reach our cashier &amp; account support team directly on Telegram for fast assistance.
            </p>
          </div>
        </div>
        <a
          href={
            siteSettings?.telegramUrl?.startsWith('https://')
              ? siteSettings.telegramUrl
              : 'https://t.me/Hourdrop'
          }
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Headphones className="w-3.5 h-3.5" />
          <span>Live Support</span>
          <ExternalLink className="w-3.5 h-3.5 opacity-90" />
        </a>
      </div>

      {/* Pending Approval Requests */}
      {transactions.some((t) => t.status === 'pending') && (
        <section className="wallet-themed-surface border rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-white/[0.09] sm:px-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Pending Admin Approval
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Deposit and withdrawal requests awaiting confirmation.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-yellow-500/35 bg-yellow-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-yellow-700 dark:text-yellow-300">
              {transactions.filter((t) => t.status === 'pending').length} pending
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {transactions
              .filter((t) => t.status === 'pending')
              .map((tx) => (
                <div key={tx.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold uppercase text-yellow-600 dark:text-yellow-400">
                        {tx.type}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {formatCryptoAmount(Math.abs(tx.amount))} USDT
                      </span>
                      {tx.network && <NetworkLabel network={tx.network} />}
                    </div>
                    {tx.address && (
                      <div className="break-all font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        Address: {tx.address}
                      </div>
                    )}
                    {tx.type === 'deposit' && pendingCheckMsg[tx.id] && (
                      <div
                        className={`text-[11px] ${
                          pendingCheckMsg[tx.id].ok
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-yellow-700 dark:text-yellow-300'
                        }`}
                      >
                        {pendingCheckMsg[tx.id].text}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-md border border-yellow-500/30 bg-yellow-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-yellow-700 dark:text-yellow-300">
                      {tx.type === 'deposit' ? 'Scanning on-chain' : 'Pending review'}
                    </span>
                    {tx.type === 'deposit' && (
                      <button
                        type="button"
                        disabled={checkingTxId === tx.id}
                        onClick={() => void handleCheckDepositOnchain(tx.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#18171A] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                      >
                        <RefreshCw className={`h-3 w-3 ${checkingTxId === tx.id ? 'animate-spin' : ''}`} />
                        {checkingTxId === tx.id ? 'Checking…' : 'Check now'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Improved Wallet Transaction Ledger */}
      <div className="wallet-themed-surface border rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-white/[0.09] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                USDT Transaction Ledger
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Complete audit history of deposits, withdrawals, hourly rain claims, tips, and game
                settlements.
              </p>
            </div>
            <div className="grid w-full grid-cols-3 gap-1.5 text-xs font-mono sm:w-auto sm:gap-2">
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.09] rounded-lg px-3 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Deposited</div>
                <div className="text-blue-600 dark:text-blue-400 font-semibold">
                  {formatUsd(
                    transactions
                      .filter((t) => t.type === 'deposit' && (t.status || 'approved') === 'approved')
                      .reduce((s, t) => s + Math.abs(t.usdValue || t.amount), 0)
                  )}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.09] rounded-lg px-3 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Withdrawn</div>
                <div className="text-slate-900 dark:text-slate-100 font-semibold">
                  {formatUsd(
                    transactions
                      .filter(
                        (t) => t.type === 'withdrawal' && (t.status || 'approved') === 'approved'
                      )
                      .reduce((s, t) => s + Math.abs(t.usdValue || t.amount), 0)
                  )}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-[#111113] border border-slate-200 dark:border-white/[0.09] rounded-lg px-3 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Pending</div>
                <div className="text-yellow-600 dark:text-yellow-400 font-semibold">
                  {transactions.filter((t) => t.status === 'pending').length}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full items-center gap-1 overflow-x-auto bg-slate-100 dark:bg-[#111113] p-1 rounded-lg border border-slate-200 dark:border-white/[0.09] text-[11px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-auto sm:flex-wrap">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'deposits', label: 'Deposits' },
                  { id: 'withdrawals', label: 'Withdrawals' },
                  { id: 'rain_bonus', label: 'Rain & Bonus' },
                  { id: 'tips_games', label: 'Tips & Games' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTxTypeFilter(tab.id)}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    txTypeFilter === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-1 justify-end">
              <select
                value={txStatusFilter}
                onChange={(e) => setTxStatusFilter(e.target.value as typeof txStatusFilter)}
                className="bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>

              <div className="relative min-w-0 flex-1 sm:flex-none sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search TX, address, details..."
                  className="w-full bg-slate-50 dark:bg-[#111113] border border-slate-300 dark:border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {(() => {
          const q = txSearch.trim().toLowerCase();
          const filteredTx = transactions.filter((tx) => {
            const st = tx.status || 'approved';
            if (txStatusFilter !== 'all' && st !== txStatusFilter) return false;
            if (txTypeFilter === 'deposits' && tx.type !== 'deposit') return false;
            if (txTypeFilter === 'withdrawals' && tx.type !== 'withdrawal') return false;
            if (
              txTypeFilter === 'rain_bonus' &&
              !['airdrop', 'rain_unlock', 'bonus_unlock', 'admin_adjustment'].includes(tx.type)
            ) {
              return false;
            }
            if (txTypeFilter === 'tips_games' && !['tip', 'bet', 'payout'].includes(tx.type)) {
              return false;
            }
            if (q) {
              const hay =
                `${tx.id} ${tx.type} ${tx.details} ${tx.address || ''} ${tx.txHash || ''} ${tx.adminNote || ''} ${tx.network || ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

          const visibleTx = showAllTx ? filteredTx : filteredTx.slice(0, 30);

          if (filteredTx.length === 0) {
            return (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {transactions.length === 0
                  ? 'No wallet transactions yet. Deposit USDT via ERC20 or BEP20 above to get started.'
                  : 'No transactions match your current filter or search.'}
              </div>
            );
          }

          return (
            <>
              <div className="md:hidden divide-y divide-slate-200 dark:divide-white/[0.06]">
                {visibleTx.map((tx) => {
                  const status = tx.status || 'approved';
                  const isCopiedAddr = copiedTxField === `${tx.id}:addr`;
                  const isCopiedHash = copiedTxField === `${tx.id}:hash`;
                  const date = new Date(tx.createdAt);
                  return (
                    <div key={tx.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold capitalize text-slate-900 dark:text-white">
                            {tx.type === 'tip' ? (
                              <span className="text-yellow-600 dark:text-yellow-400 font-semibold">
                                Admin Tip
                              </span>
                            ) : (
                              tx.type.replace('_', ' ')
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                              <CurrencyBadge currency="USDT" size="sm" />
                              USDT
                            </span>
                            {tx.network && <NetworkLabel network={tx.network} />}
                            {tx.walletType === 'rain' && (
                              <span className="uppercase text-sky-600 dark:text-sky-400">Rain</span>
                            )}
                            {tx.walletType === 'bonus' && (
                              <span className="uppercase text-rose-600 dark:text-rose-400">Bonus</span>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div
                            className={`font-mono text-sm font-bold tabular-nums ${
                              tx.amount >= 0
                                ? 'text-yellow-600 dark:text-yellow-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {tx.amount >= 0 ? '+' : ''}
                            {formatCryptoAmount(tx.amount)} USDT
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[10px] font-semibold uppercase ${
                              status === 'pending'
                                ? 'text-yellow-600 dark:text-yellow-400'
                                : status === 'rejected'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {status}
                          </div>
                        </div>
                      </div>

                      <div className="break-words text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        {tx.details}
                      </div>

                      {(tx.address || tx.txHash) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {tx.address && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(tx.address || '');
                                setCopiedTxField(`${tx.id}:addr`);
                                setTimeout(() => setCopiedTxField(null), 1200);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 hover:text-blue-600 dark:border-white/[0.08] dark:bg-[#111113] dark:hover:text-blue-400"
                            >
                              <span>
                                Addr: {tx.address.slice(0, 8)}...{tx.address.slice(-5)}
                              </span>
                              {isCopiedAddr ? (
                                <Check className="h-2.5 w-2.5 text-yellow-600 dark:text-yellow-400" />
                              ) : (
                                <Copy className="h-2.5 w-2.5" />
                              )}
                            </button>
                          )}
                          {tx.txHash && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(tx.txHash || '');
                                setCopiedTxField(`${tx.id}:hash`);
                                setTimeout(() => setCopiedTxField(null), 1200);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 hover:text-blue-600 dark:border-white/[0.08] dark:bg-[#111113] dark:hover:text-blue-400"
                            >
                              <span>TX: {tx.txHash.slice(0, 10)}...</span>
                              {isCopiedHash ? (
                                <Check className="h-2.5 w-2.5 text-yellow-600 dark:text-yellow-400" />
                              ) : (
                                <Copy className="h-2.5 w-2.5" />
                              )}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {date.toLocaleDateString()} · {date.toLocaleTimeString()}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.09] text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#111113]">
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Chain / Wallet</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Address / TX / Details</th>
                      <th className="py-2.5 px-4 text-right">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] text-xs">
                    {visibleTx.map((tx) => {
                      const status = tx.status || 'approved';
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                        >
                          <td className="py-2.5 px-4 capitalize text-slate-800 dark:text-slate-200 font-medium whitespace-nowrap">
                            {tx.type === 'tip' ? (
                              <span className="text-yellow-600 dark:text-yellow-400 font-semibold">
                                Admin Tip
                              </span>
                            ) : (
                              tx.type.replace('_', ' ')
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                              <CurrencyBadge currency="USDT" size="sm" />
                              <span>USDT</span>
                              {tx.network && (
                                <>
                                  <span className="text-slate-400 dark:text-slate-600">·</span>
                                  <NetworkLabel network={tx.network} />
                                </>
                              )}
                              {tx.walletType === 'rain' && (
                                <>
                                  <span className="text-slate-400 dark:text-slate-600">·</span>
                                  <span className="text-sky-600 dark:text-sky-400 uppercase">
                                    Rain
                                  </span>
                                </>
                              )}
                              {tx.walletType === 'bonus' && (
                                <>
                                  <span className="text-slate-400 dark:text-slate-600">·</span>
                                  <span className="text-rose-600 dark:text-rose-400 uppercase">
                                    Bonus
                                  </span>
                                </>
                              )}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                              tx.amount >= 0
                                ? 'text-yellow-600 dark:text-yellow-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {tx.amount >= 0 ? '+' : ''}
                            {formatCryptoAmount(tx.amount)} USDT
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] uppercase whitespace-nowrap">
                            <span
                              className={
                                status === 'pending'
                                  ? 'text-yellow-600 dark:text-yellow-400 font-semibold'
                                  : status === 'rejected'
                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                    : 'text-blue-600 dark:text-blue-400 font-semibold'
                              }
                            >
                              {status}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 max-w-[340px] space-y-0.5">
                            <div className="truncate" title={tx.details}>
                              {tx.details}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {tx.address && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(tx.address || '');
                                    setCopiedTxField(`${tx.id}:addr`);
                                    setTimeout(() => setCopiedTxField(null), 1200);
                                  }}
                                  className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                  title={tx.address}
                                >
                                  <span>
                                    Addr: {tx.address.slice(0, 8)}...{tx.address.slice(-5)}
                                  </span>
                                  {copiedTxField === `${tx.id}:addr` ? (
                                    <Check className="w-2.5 h-2.5 text-yellow-600 dark:text-yellow-400" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5" />
                                  )}
                                </button>
                              )}
                              {tx.txHash && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(tx.txHash || '');
                                    setCopiedTxField(`${tx.id}:hash`);
                                    setTimeout(() => setCopiedTxField(null), 1200);
                                  }}
                                  className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                  title={tx.txHash}
                                >
                                  <span>TX: {tx.txHash.slice(0, 10)}...</span>
                                  {copiedTxField === `${tx.id}:hash` ? (
                                    <Check className="w-2.5 h-2.5 text-yellow-600 dark:text-yellow-400" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                            <div>{new Date(tx.createdAt).toLocaleDateString()}</div>
                            <div>{new Date(tx.createdAt).toLocaleTimeString()}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredTx.length > 30 && (
                <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-mono">
                    Showing {visibleTx.length} of {filteredTx.length} entries
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllTx((s) => !s)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    {showAllTx ? 'Show Fewer' : `Show All ${filteredTx.length}`}
                  </button>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
}
