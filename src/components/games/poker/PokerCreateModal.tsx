import { Coins, Lock, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api';
import type {
  ClientUser,
  PokerTableDetail,
  PokerTableKind,
  PokerTableSummary,
  PokerTableVariant,
} from '../../../types';

interface PokerCreateModalProps {
  open: boolean;
  defaultKind: PokerTableKind;
  user: ClientUser | null;
  onClose: () => void;
  onCreated: (table: PokerTableDetail, tables: PokerTableSummary[], updatedUser?: ClientUser) => void;
}

export function PokerCreateModal({
  open,
  defaultKind,
  user,
  onClose,
  onCreated,
}: PokerCreateModalProps) {
  const [kind, setKind] = useState<PokerTableKind>(defaultKind);
  const [tournamentMode, setTournamentMode] = useState<'buyin' | 'freeroll'>('buyin');
  const [name, setName] = useState('');
  const [variant, setVariant] = useState<PokerTableVariant>('texas_holdem');
  const [smallBlind, setSmallBlind] = useState(defaultKind === 'cash' ? 0.5 : 25);
  const [bigBlind, setBigBlind] = useState(defaultKind === 'cash' ? 1 : 50);
  const [minBuyIn, setMinBuyIn] = useState(20);
  const [maxBuyIn, setMaxBuyIn] = useState(100);
  const [startingStack, setStartingStack] = useState(3000);
  const [tournamentBuyIn, setTournamentBuyIn] = useState(10);
  const [freerollPrizePot, setFreerollPrizePot] = useState(25);
  const [blindIntervalMinutes, setBlindIntervalMinutes] = useState(5);
  const [maxSeats, setMaxSeats] = useState(6);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setTournamentMode('buyin');
    setName('');
    setVariant('texas_holdem');
    setSmallBlind(defaultKind === 'cash' ? 0.5 : 25);
    setBigBlind(defaultKind === 'cash' ? 1 : 50);
    setPasscode('');
    setError(null);
  }, [open, defaultKind]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const mainUsdt = user?.balances?.USDT ?? 0;

  const handleKindSwitch = (nextKind: PokerTableKind) => {
    setKind(nextKind);
    if (nextKind === 'cash') {
      setSmallBlind(0.5);
      setBigBlind(1);
    } else {
      setSmallBlind(25);
      setBigBlind(50);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError('Please sign in first.');
      return;
    }
    if (name.trim().length < 3) {
      setError('Name must be at least 3 characters.');
      return;
    }
    if (kind === 'tournament' && tournamentMode === 'freeroll') {
      if (!Number.isFinite(freerollPrizePot) || freerollPrizePot < 1) {
        setError('Freeroll total prize pot must be at least $1.00 USDT.');
        return;
      }
      if (freerollPrizePot > mainUsdt + 1e-9) {
        setError(
          `Insufficient Main Wallet balance ($${mainUsdt.toFixed(2)} USDT available) to fund $${freerollPrizePot.toFixed(2)} USDT.`
        );
        return;
      }
    }
    if (kind === 'tournament' && passcode.trim().length > 0 && passcode.trim().length < 3) {
      setError('Passcode must be at least 3 characters, or leave blank for open entry.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = kind === 'tournament' ? '/api/poker/tables/tournament' : '/api/poker/tables/cash';
      const body =
        kind === 'tournament'
          ? {
              name: name.trim(),
              variant,
              smallBlind,
              bigBlind,
              startingStack,
              tournamentBuyIn: tournamentMode === 'freeroll' ? 0 : tournamentBuyIn,
              guaranteedPrize: tournamentMode === 'freeroll' ? freerollPrizePot : 0,
              blindIntervalMinutes,
              maxSeats,
              passcode: passcode.trim() || undefined,
            }
          : {
              name: name.trim(),
              variant,
              smallBlind,
              bigBlind,
              minBuyIn,
              maxBuyIn,
              maxSeats,
            };

      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onCreated(data.table, data.tables, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create table.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="poker-create-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <h2 id="poker-create-title" className="text-lg font-semibold text-white">
            {kind === 'tournament'
              ? tournamentMode === 'freeroll'
                ? 'Host Freeroll Tournament'
                : 'Create Poker Tournament'
              : 'Open Poker Cash Table'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => handleKindSwitch('tournament')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              kind === 'tournament' ? 'bg-slate-800 text-amber-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Tournament
          </button>
          <button
            type="button"
            onClick={() => handleKindSwitch('cash')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              kind === 'cash' ? 'bg-slate-800 text-amber-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Cash Table
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 max-h-[74vh] overflow-y-auto pr-1">
          {kind === 'tournament' && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setTournamentMode('buyin')}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  tournamentMode === 'buyin'
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Buy-In Tournament
              </button>
              <button
                type="button"
                onClick={() => setTournamentMode('freeroll')}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  tournamentMode === 'freeroll'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Freeroll (You Fund Prize)
              </button>
            </div>
          )}

          <div>
            <label htmlFor="pkr-create-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              {kind === 'tournament' ? 'Tournament Name' : 'Table Name'}
            </label>
            <input
              id="pkr-create-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={kind === 'tournament' ? 'e.g., Midnight Bounty Sit & Go' : 'e.g., Emerald Ring $0.50/$1'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="pkr-create-variant" className="block text-xs font-medium text-slate-300 mb-1.5">
                Game Format
              </label>
              <select
                id="pkr-create-variant"
                value={variant}
                onChange={(e) => setVariant(e.target.value as PokerTableVariant)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="texas_holdem">No-Limit Hold&apos;em</option>
                <option value="all_in_fold">All-In or Fold (AoF)</option>
              </select>
            </div>
            <div>
              <label htmlFor="pkr-create-seats" className="block text-xs font-medium text-slate-300 mb-1.5">
                Max Seats
              </label>
              <select
                id="pkr-create-seats"
                value={maxSeats}
                onChange={(e) => setMaxSeats(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
              >
                <option value={2}>2 (Heads-Up)</option>
                <option value={4}>4-Max</option>
                <option value={6}>6-Max</option>
                <option value={9}>9-Max Full Ring</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="pkr-create-sb" className="block text-xs font-medium text-slate-300 mb-1.5">
                Small Blind {kind === 'cash' ? '(USDT)' : '(Chips)'}
              </label>
              <input
                id="pkr-create-sb"
                type="number"
                step={kind === 'cash' ? '0.05' : '5'}
                min={kind === 'cash' ? 0.05 : 5}
                value={smallBlind}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSmallBlind(val);
                  setBigBlind(Number((val * 2).toFixed(2)));
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pkr-create-bb" className="block text-xs font-medium text-slate-300 mb-1.5">
                Big Blind {kind === 'cash' ? '(USDT)' : '(Chips)'}
              </label>
              <input
                id="pkr-create-bb"
                type="number"
                step={kind === 'cash' ? '0.05' : '5'}
                min={kind === 'cash' ? 0.1 : 10}
                value={bigBlind}
                onChange={(e) => setBigBlind(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {kind === 'tournament' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                {tournamentMode === 'buyin' ? (
                  <div>
                    <label htmlFor="pkr-create-buyin" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Entry Fee (USDT)
                    </label>
                    <input
                      id="pkr-create-buyin"
                      type="number"
                      step="0.5"
                      min={0}
                      value={tournamentBuyIn}
                      onChange={(e) => setTournamentBuyIn(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="pkr-create-pot" className="block text-xs font-medium text-amber-300 mb-1.5">
                      Prize Pot (USDT)
                    </label>
                    <input
                      id="pkr-create-pot"
                      type="number"
                      step="1"
                      min={1}
                      value={freerollPrizePot}
                      onChange={(e) => setFreerollPrizePot(Number(e.target.value))}
                      className="w-full rounded-lg border border-amber-500/60 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="pkr-create-stack" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Starting Chips
                  </label>
                  <input
                    id="pkr-create-stack"
                    type="number"
                    min={500}
                    value={startingStack}
                    onChange={(e) => setStartingStack(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="pkr-create-timer" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Blind Timer (m)
                  </label>
                  <input
                    id="pkr-create-timer"
                    type="number"
                    min={1}
                    max={60}
                    value={blindIntervalMinutes}
                    onChange={(e) => setBlindIntervalMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {tournamentMode === 'freeroll' && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-amber-200">
                    <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      Free entry for players ·{' '}
                      <strong className="font-mono tabular-nums">${freerollPrizePot.toFixed(2)} USDT</strong>{' '}
                      deducted from your Main Wallet
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-300 shrink-0">
                    Bal: ${mainUsdt.toFixed(2)}
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="pkr-create-pass"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Tournament Passcode (optional)</span>
                </label>
                <input
                  id="pkr-create-pass"
                  type="text"
                  maxLength={32}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Leave blank for open entry, or enter 3–32 chars"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="pkr-create-cmin" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Min Buy-In (USDT)
                </label>
                <input
                  id="pkr-create-cmin"
                  type="number"
                  step="1"
                  min={1}
                  value={minBuyIn}
                  onChange={(e) => setMinBuyIn(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="pkr-create-cmax" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Max Buy-In (USDT)
                </label>
                <input
                  id="pkr-create-cmax"
                  type="number"
                  step="1"
                  min={2}
                  value={maxBuyIn}
                  onChange={(e) => setMaxBuyIn(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Creating...'
                : kind === 'tournament'
                  ? tournamentMode === 'freeroll'
                    ? `Launch Freeroll (-$${freerollPrizePot.toFixed(2)})`
                    : 'Create Tournament'
                  : 'Create Cash Table'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
