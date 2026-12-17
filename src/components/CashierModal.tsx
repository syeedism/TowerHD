import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ClientUser,
  DepositCurrencyConfig,
  SiteSettings,
  TransactionRecord,
  UsdtNetwork,
} from '../types';
import { CurrencyBadge, formatCryptoAmount, formatUsd } from './CryptoIcon';

const DEFAULT_FALLBACK_USDT_ADDRESS = '0x9b2ebB098CF9dD0Cf0C461Ed50145864D960550c';

export interface CashierModalProps {
  open: boolean;
  onClose: () => void;
  user: ClientUser;
  siteSettings?: SiteSettings;
  depositCurrencies?: DepositCurrencyConfig[];
  initialTab?: 'deposit' | 'withdraw';
  initialCurrencyId?: string;
  onUserUpdate: (u: ClientUser) => void;
  onWalletUpdated?: () => void;
}

export function CashierModal({
  open,
  onClose,
  user,
  siteSettings,
  depositCurrencies = [],
  initialTab = 'deposit',
  initialCurrencyId,
  onUserUpdate,
  onWalletUpdated,
}: CashierModalProps) {
  const [tab, setTab] = useState<'deposit' | 'withdraw'>(initialTab);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const fallbackCurrencies = useMemo<DepositCurrencyConfig[]>(
    () => [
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
    ],
    [user?.depositAddresses?.ERC20, user?.depositAddresses?.BEP20]
  );

  const enabledDepositCurrencies = useMemo(() => {
    const raw = depositCurrencies.length > 0 ? depositCurrencies : fallbackCurrencies;
    return raw.filter((c) => c.enabled);
  }, [depositCurrencies, fallbackCurrencies]);

  const [selectedCurrencyId, setSelectedCurrencyId] = useState<string>(
    () => initialCurrencyId || enabledDepositCurrencies[0]?.id || 'depcur_usdt_erc20'
  );
  const [depAmount, setDepAmount] = useState('100');
  const [depTxHash, setDepTxHash] = useState('');
  const [depQrUrl, setDepQrUrl] = useState('');
  const [depLoading, setDepLoading] = useState(false);
  const [depMsg, setDepMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [wdNetwork, setWdNetwork] = useState<UsdtNetwork>('ERC20');
  const [wdAmount, setWdAmount] = useState('');
  const [wdAddress, setWdAddress] = useState('');
  const [wdLoading, setWdLoading] = useState(false);
  const [wdMsg, setWdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setClosing(false);
      onClose();
    }, 220);
  }, [closing, onClose]);

  useEffect(() => {
    if (!open) return;
    setClosing(false);
    setTab(initialTab);
    if (initialCurrencyId) {
      setSelectedCurrencyId(initialCurrencyId);
    }
    setDepMsg(null);
    setWdMsg(null);
    // Only reset when the modal is (re)opened or the requested tab/currency changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, initialCurrencyId]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, requestClose]);

  const activeCurrency =
    enabledDepositCurrencies.find((c) => c.id === selectedCurrencyId) ||
    enabledDepositCurrencies[0] ||
    fallbackCurrencies[0];

  useEffect(() => {
    if (
      enabledDepositCurrencies.length > 0 &&
      !enabledDepositCurrencies.some((c) => c.id === selectedCurrencyId)
    ) {
      setSelectedCurrencyId(enabledDepositCurrencies[0].id);
    }
  }, [enabledDepositCurrencies, selectedCurrencyId]);

  const activeDepositAddress = useMemo(() => {
    if (!activeCurrency) return '';
    if (
      activeCurrency.symbol.toUpperCase() === 'USDT' &&
      (activeCurrency.network === 'ERC20' || activeCurrency.network === 'BEP20')
    ) {
      const userAddr = user?.depositAddresses?.[activeCurrency.network as UsdtNetwork];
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
  }, [activeCurrency, user?.depositAddresses]);

  useEffect(() => {
    if (!open || tab !== 'deposit' || !activeDepositAddress) {
      setDepQrUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeDepositAddress, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B0E14', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDepQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDepQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, activeDepositAddress]);

  if (!open) return null;

  const mainUsdt = user.balances.USDT || 0;
  const rainUsdt = user.rainBalanceUsdt || 0;
  const bonusUsdt = user.bonusBalanceUsdt || 0;

  const copyValue = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleSelectDepositCurrency = (cur: DepositCurrencyConfig) => {
    setSelectedCurrencyId(cur.id);
    setDepMsg(null);
    if (cur.symbol.toUpperCase() === 'USDT' && cur.usdRate === 1) {
      setDepAmount('100');
    } else if (cur.usdRate > 0) {
      const targetTokenAmt = 100 / cur.usdRate;
      setDepAmount(
        targetTokenAmt >= 1
          ? Number(targetTokenAmt.toFixed(2)).toString()
          : Number(targetTokenAmt.toFixed(6)).toString()
      );
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCurrency) return;
    setDepMsg(null);
    setDepLoading(true);
    const numericAmt = Number(depAmount);
    const creditUsdtPreview = numericAmt * (activeCurrency.usdRate || 1);
    try {
      const res = await apiRequest<{
        pending?: boolean;
        autoApproved?: boolean;
        user: ClientUser;
        transaction?: TransactionRecord;
        transactions: TransactionRecord[];
      }>('/api/wallet/deposit', {
        method: 'POST',
        body: JSON.stringify({
          depositCurrencyId: activeCurrency.id,
          network: activeCurrency.network,
          tokenAmount: numericAmt,
          txHash: depTxHash.trim() || undefined,
        }),
      });
      onUserUpdate(res.user);
      setDepTxHash('');
      setDepMsg({
        ok: true,
        text: res.autoApproved
          ? `On-chain transfer verified & auto-approved! +${creditUsdtPreview.toFixed(2)} USDT (${activeCurrency.network}) credited to your Main Wallet.`
          : `Deposit request (${numericAmt} ${activeCurrency.symbol} ≈ ${creditUsdtPreview.toFixed(2)} USDT via ${activeCurrency.network}) submitted. Scanning public blockchain every 20s for automatic approval.`,
      });
      onWalletUpdated?.();
    } catch (err) {
      setDepMsg({ ok: false, text: err instanceof Error ? err.message : 'Deposit failed.' });
    } finally {
      setDepLoading(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdMsg(null);
    setWdLoading(true);
    try {
      const res = await apiRequest<{
        user: ClientUser;
        estimatedTime?: string;
        transactions: TransactionRecord[];
      }>('/api/wallet/withdraw', {
        method: 'POST',
        body: JSON.stringify({
          network: wdNetwork,
          amount: Number(wdAmount),
          address: wdAddress,
        }),
      });
      onUserUpdate(res.user);
      setWdAmount('');
      setWdMsg({
        ok: true,
        text: `USDT (${wdNetwork}) withdrawal request submitted for Admin approval (${res.estimatedTime || '5–20 mins'} · No KYC required).`,
      });
      onWalletUpdated?.();
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Withdrawal failed.' });
    } finally {
      setWdLoading(false);
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] flex items-end justify-center overflow-y-auto overscroll-contain bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4 ${
        closing ? 'animate-backdrop-fade-out' : 'animate-backdrop-fade'
      }`}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="cashier-modal-title"
        className={`wallet-themed-surface flex max-h-[94dvh] w-full max-w-[980px] flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:max-h-[92dvh] sm:rounded-3xl ${
          closing ? 'animate-wallet-detail-out' : 'animate-wallet-detail-in'
        }`}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-slate-200/80 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent px-4 pb-3 pt-4 dark:border-white/[0.08] sm:px-6 sm:pb-4 sm:pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="wallet-theme-accent-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:h-11 sm:w-11">
                <Wallet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="cashier-modal-title"
                  className="font-display text-lg font-extrabold leading-tight text-slate-900 dark:text-white sm:text-xl"
                >
                  Cashier
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 sm:text-xs">
                  Deposit USDT via QR or request a withdrawal.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Close cashier"
              className="rounded-xl border border-slate-200 bg-white/80 p-2 text-slate-600 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.09]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { label: 'Main', value: mainUsdt, tone: 'text-amber-700 dark:text-amber-300' },
              { label: 'Rain', value: rainUsdt, tone: 'text-sky-700 dark:text-sky-300' },
              { label: 'Bonus', value: bonusUsdt, tone: 'text-rose-700 dark:text-rose-300' },
            ].map((item) => (
              <div
                key={item.label}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/75 px-2.5 py-1 font-mono text-[11px] dark:border-white/[0.08] dark:bg-white/[0.04]"
              >
                <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                <span className={`font-bold tabular-nums ${item.tone}`}>{formatUsd(item.value)}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-[#111113]/80">
            <button
              type="button"
              onClick={() => setTab('deposit')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                tab === 'deposit'
                  ? 'bg-[var(--wallet-accent)] text-stone-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              Deposit
            </button>
            <button
              type="button"
              onClick={() => setTab('withdraw')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                tab === 'withdraw'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Withdraw
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {tab === 'deposit' && (
            <form onSubmit={handleDeposit} className="space-y-4">
              {siteSettings?.depositsEnabled === false || enabledDepositCurrencies.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-400">
                  Deposits are temporarily paused by Admin. Please check back shortly.
                </div>
              ) : (
                <>
                  <div>
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Currency &amp; network
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {enabledDepositCurrencies.map((cur) => {
                        const isSelected = cur.id === activeCurrency.id;
                        return (
                          <button
                            key={cur.id}
                            type="button"
                            onClick={() => handleSelectDepositCurrency(cur)}
                            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-xs font-semibold transition-all ${
                              isSelected
                                ? 'border-[var(--wallet-accent)] bg-[var(--wallet-accent-soft)] text-slate-950 shadow-xs dark:text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300 dark:hover:border-white/20'
                            }`}
                          >
                            <CurrencyBadge symbol={cur.symbol} size="sm" />
                            <span className="truncate">
                              {cur.symbol} · {cur.network}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
                    {/* QR display */}
                    <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-4 text-center dark:border-white/[0.09] dark:from-[#15151A] dark:to-[#111113] sm:p-5">
                      <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--wallet-accent-soft)] px-2.5 py-1 font-mono text-[10.5px] font-bold text-[var(--wallet-accent)]">
                        <CurrencyBadge symbol={activeCurrency.symbol} size="sm" />
                        {activeCurrency.symbol} · {activeCurrency.network}
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-[0_14px_36px_-18px_rgba(15,23,42,0.45)] dark:border-white/10">
                        {depQrUrl ? (
                          <img
                            src={depQrUrl}
                            alt={`${activeCurrency.symbol} ${activeCurrency.network} deposit QR code`}
                            className="block h-40 w-40 sm:h-48 sm:w-48"
                          />
                        ) : (
                          <div className="flex h-40 w-40 items-center justify-center text-[11px] text-slate-400 sm:h-48 sm:w-48">
                            <RefreshCw className="mr-1.5 h-4 w-4 animate-spin" />
                            Generating QR…
                          </div>
                        )}
                      </div>
                      <p className="mt-3 max-w-xs text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        Scan with your wallet app or copy the address below. Send only{' '}
                        <span className="font-semibold text-slate-900 dark:text-slate-200">
                          {activeCurrency.symbol} on {activeCurrency.network}
                        </span>
                        .
                      </p>
                      <div className="mt-3 w-full rounded-xl border border-slate-200 bg-white/90 p-2 dark:border-white/[0.09] dark:bg-[#18171A]">
                        <div className="mb-1 flex items-center justify-between gap-2 px-0.5 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <span>Deposit address</span>
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" />
                            Verified network
                          </span>
                        </div>
                        <div className="break-all rounded-lg bg-slate-50 px-2.5 py-2 text-left font-mono text-[10.5px] leading-relaxed text-slate-800 dark:bg-[#111113] dark:text-slate-200 sm:text-[11px]">
                          {activeDepositAddress || 'Generating address…'}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(activeCurrency.id, activeDepositAddress)}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--wallet-accent-soft)] px-3 py-2 text-[11px] font-bold text-[var(--wallet-accent)] transition-[filter] hover:brightness-110"
                        >
                          {copiedKey === activeCurrency.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Address copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy address
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Deposit form */}
                    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white/70 p-4 dark:border-white/[0.09] dark:bg-white/[0.025] sm:p-5">
                      <div>
                        <div className="mb-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Amount ({activeCurrency.symbol})
                          </span>
                          <span className="font-mono text-[11px] text-[var(--wallet-accent)]">
                            ≈ {formatUsd((Number(depAmount) || 0) * (activeCurrency.usdRate || 1))} USDT
                          </span>
                        </div>
                        <div className="mb-2 grid grid-cols-4 gap-1.5">
                          {[50, 100, 500, 1000].map((usdPreset) => {
                            const rate = activeCurrency.usdRate > 0 ? activeCurrency.usdRate : 1;
                            const tokenPreset =
                              rate === 1
                                ? usdPreset
                                : Number((usdPreset / rate).toFixed(rate >= 100 ? 6 : 3));
                            const isPresetMatch =
                              Math.abs((Number(depAmount) || 0) * rate - usdPreset) < 0.02;
                            return (
                              <button
                                key={usdPreset}
                                type="button"
                                onClick={() => setDepAmount(String(tokenPreset))}
                                className={`rounded-lg border py-2 font-mono text-[11px] font-semibold transition-colors ${
                                  isPresetMatch
                                    ? 'border-[var(--wallet-accent)] bg-[var(--wallet-accent-soft)] text-slate-950 dark:text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300'
                                }`}
                              >
                                ${usdPreset}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="number"
                          min="0.000001"
                          step="any"
                          required
                          inputMode="decimal"
                          value={depAmount}
                          onChange={(e) => setDepAmount(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-base font-bold text-slate-900 focus:border-[var(--wallet-accent)] focus:outline-none dark:border-white/[0.1] dark:bg-[#111113] dark:text-white"
                        />
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                          <span>
                            Min: ${Math.max(0.1, activeCurrency.minDepositUsd || 1).toFixed(2)} USD
                          </span>
                          <span>Settles as USDT in Main Wallet</span>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                          Transaction hash <span className="opacity-70">(optional)</span>
                        </label>
                        <input
                          type="text"
                          value={depTxHash}
                          onChange={(e) => setDepTxHash(e.target.value)}
                          placeholder={`Paste ${activeCurrency.network} TX hash after sending`}
                          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-900 focus:border-[var(--wallet-accent)] focus:outline-none dark:border-white/[0.1] dark:bg-[#111113] dark:text-white"
                        />
                      </div>

                      {activeCurrency.usdRate !== 1 && (
                        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--wallet-accent)]" />
                          <span>
                            1 {activeCurrency.symbol} = $
                            {activeCurrency.usdRate.toLocaleString('en-US')} USDT
                          </span>
                        </div>
                      )}

                      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span>
                          Deposits auto-scan the public blockchain and approve once the matching
                          amount confirms. Approved deposits carry{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            0x wager
                          </span>{' '}
                          in your Main Wallet.
                        </span>
                      </div>

                      {depMsg && (
                        <div
                          className={`rounded-xl border px-3 py-2.5 text-xs ${
                            depMsg.ok
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {depMsg.text}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={depLoading}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 px-4 py-3 text-sm font-extrabold text-stone-950 shadow-sm transition-all hover:brightness-105 disabled:opacity-50"
                      >
                        <ArrowDownToLine className="h-4 w-4" />
                        {depLoading
                          ? 'Submitting…'
                          : `Submit ${activeCurrency.symbol} (${activeCurrency.network}) Deposit`}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          )}

          {tab === 'withdraw' && (
            <div className="mx-auto max-w-xl">
              {siteSettings?.withdrawalsEnabled === false ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-400">
                  Withdrawals are temporarily paused by Admin. Please check back shortly.
                </div>
              ) : (
                <form onSubmit={handleWithdraw} className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4 dark:border-white/[0.09] dark:from-[#15151A] dark:to-[#111113]">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Available to withdraw
                        </div>
                        <div className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                          {formatCryptoAmount(mainUsdt)}{' '}
                          <span className="text-xs font-semibold opacity-70">USDT</span>
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-2 text-[var(--wallet-accent)] dark:border-white/[0.08] dark:bg-[#18171A]">
                        <ArrowUpFromLine className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-[11px] dark:border-white/[0.08]">
                      <div>
                        <span className="block text-slate-500 dark:text-slate-400">Limits</span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          ${(siteSettings?.minWithdrawalUsd ?? 1).toFixed(2)} – $
                          {(siteSettings?.maxWithdrawalUsd ?? 50000).toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-slate-500 dark:text-slate-400">Status</span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {siteSettings?.requireKycForWithdrawal
                            ? user.kyc?.status === 'verified'
                              ? 'KYC verified'
                              : 'KYC required'
                            : '0x wager · No KYC'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Withdrawal network
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['ERC20', 'BEP20'] as UsdtNetwork[]).map((net) => (
                        <button
                          key={net}
                          type="button"
                          onClick={() => setWdNetwork(net)}
                          className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                            wdNetwork === net
                              ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300'
                          }`}
                        >
                          <CurrencyBadge currency="USDT" size="sm" />
                          USDT · {net}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Destination {wdNetwork} address
                    </label>
                    <input
                      type="text"
                      required
                      value={wdAddress}
                      onChange={(e) => setWdAddress(e.target.value)}
                      placeholder="0x..."
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none dark:border-white/[0.1] dark:bg-[#111113] dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        Amount (USDT)
                      </label>
                      <button
                        type="button"
                        onClick={() => setWdAmount(formatCryptoAmount(mainUsdt))}
                        className="font-mono text-[11px] font-semibold text-[var(--wallet-accent)] hover:underline"
                      >
                        Max: {formatCryptoAmount(mainUsdt)}
                      </button>
                    </div>
                    <div className="mb-2 grid grid-cols-3 gap-1.5">
                      {[0.25, 0.5, 1].map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() =>
                            setWdAmount(formatCryptoAmount(mainUsdt * ratio))
                          }
                          className="rounded-lg border border-slate-200 bg-slate-50 py-2 font-mono text-[11px] font-semibold text-slate-700 transition-colors hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300"
                        >
                          {ratio === 1 ? 'Max' : `${ratio * 100}%`}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      inputMode="decimal"
                      value={wdAmount}
                      onChange={(e) => setWdAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 font-mono text-base font-bold text-slate-900 focus:border-rose-500 focus:outline-none dark:border-white/[0.1] dark:bg-[#111113] dark:text-white"
                    />
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-white/[0.09] dark:bg-[#111113] dark:text-slate-300">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>
                      Main Wallet USDT carries 0x deposit wager. Withdrawals are reviewed by Admin
                      in about 5–20 minutes.
                    </span>
                  </div>

                  {wdMsg && (
                    <div
                      className={`rounded-xl border px-3 py-2.5 text-xs ${
                        wdMsg.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {wdMsg.text}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={wdLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-rose-500 disabled:opacity-50"
                  >
                    <ArrowUpFromLine className="h-4 w-4" />
                    {wdLoading ? 'Submitting…' : `Withdraw USDT (${wdNetwork})`}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </section>
    </div>,
    document.body
  );
}
