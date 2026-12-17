import { Copy, Lock, Plus, Search, Trophy, Users, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../../lib/api';
import type {
  ClientUser,
  PokerTableDetail,
  PokerTableKind,
  PokerTableSummary,
} from '../../../types';
import { PokerCreateModal } from './PokerCreateModal';
import { PokerTableView } from './PokerTableView';

interface PokerGameProps {
  user: ClientUser | null;
  pokerRefreshTick?: number;
  initialJoinCode?: string | null;
  onUserUpdate: (u: ClientUser) => void;
  onRequireAuth: () => void;
}

type LobbyTab = 'all' | 'cash' | 'aof' | 'tournament' | 'promo';

export function PokerGame({
  user,
  pokerRefreshTick = 0,
  initialJoinCode = null,
  onUserUpdate,
  onRequireAuth,
}: PokerGameProps) {
  const [tables, setTables] = useState<PokerTableSummary[]>([]);
  const [activeTable, setActiveTable] = useState<PokerTableDetail | null>(null);
  const [activeTab, setActiveTab] = useState<LobbyTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [createKind, setCreateKind] = useState<PokerTableKind | null>(null);

  const [buyInTarget, setBuyInTarget] = useState<PokerTableSummary | null>(null);
  const [buyInAmount, setBuyInAmount] = useState(20);
  const [passcodeTarget, setPasscodeTarget] = useState<PokerTableSummary | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  const fetchTables = useCallback(async () => {
    try {
      const data = await apiRequest<{ tables: PokerTableSummary[] }>('/api/poker/tables');
      setTables(data.tables ?? []);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const enterTableByIdOrCode = useCallback(
    async (idOrCode: string) => {
      try {
        const data = await apiRequest<{ table: PokerTableDetail }>(
          `/api/poker/tables/${encodeURIComponent(idOrCode)}`
        );
        setActiveTable(data.table);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Poker room not found.');
      }
    },
    [notify]
  );

  useEffect(() => {
    void fetchTables();
  }, [fetchTables, pokerRefreshTick]);

  useEffect(() => {
    if (!activeTable?.id) return;
    void enterTableByIdOrCode(activeTable.id);
  }, [pokerRefreshTick, activeTable?.id, enterTableByIdOrCode]);

  // Fallback polling while seated/viewing an active poker table
  useEffect(() => {
    if (!activeTable?.id) return;
    const id = window.setInterval(() => {
      void enterTableByIdOrCode(activeTable.id);
    }, 2200);
    return () => window.clearInterval(id);
  }, [activeTable?.id, enterTableByIdOrCode]);

  useEffect(() => {
    if (initialJoinCode) {
      void enterTableByIdOrCode(initialJoinCode);
    }
  }, [initialJoinCode, enterTableByIdOrCode]);

  const filteredTables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tables.filter((t) => {
      if (activeTab === 'cash' && t.kind !== 'cash') return false;
      if (activeTab === 'aof' && t.variant !== 'all_in_fold') return false;
      if (activeTab === 'tournament' && t.kind !== 'tournament') return false;
      if (activeTab === 'promo' && !t.isPromotional && !t.isOfficial) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.shareCode.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tables, activeTab, searchQuery]);

  const handleCopyShareLink = (table: PokerTableSummary) => {
    const url = `${window.location.origin}/?poker=${encodeURIComponent(table.shareCode)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => notify(`Poker invite link copied (Code: ${table.shareCode}).`),
        () => notify(`Share code: ${table.shareCode}`)
      );
    } else {
      notify(`Share URL: ${url}`);
    }
  };

  const handleQuickJoin = async (table: PokerTableSummary) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (table.kind === 'cash') {
      const bal = user.balances.USDT || 0;
      setBuyInTarget(table);
      setBuyInAmount(
        Math.min(table.maxBuyIn, Math.max(table.minBuyIn, Math.min(bal, table.minBuyIn * 2)))
      );
      setJoinError(null);
      return;
    }
    if (table.status === 'open' && table.isPasscodeProtected) {
      setPasscodeTarget(table);
      setPasscodeInput('');
      setJoinError(null);
      return;
    }
    setJoining(true);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${table.id}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not join tournament.');
      void enterTableByIdOrCode(table.id);
    } finally {
      setJoining(false);
    }
  };

  const handleConfirmCashBuyIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!buyInTarget || !user) return;
    setJoining(true);
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${buyInTarget.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ buyInAmount }),
      });
      setBuyInTarget(null);
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Buy-in failed.');
    } finally {
      setJoining(false);
    }
  };

  const handleConfirmPasscodeJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcodeTarget || !user) return;
    if (!passcodeInput.trim()) {
      setJoinError('Enter the tournament passcode.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const data = await apiRequest<{
        table: PokerTableDetail;
        tables: PokerTableSummary[];
        user?: ClientUser;
      }>(`/api/poker/tables/${passcodeTarget.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      setPasscodeTarget(null);
      setPasscodeInput('');
      setTables(data.tables);
      setActiveTable(data.table);
      if (data.user) onUserUpdate(data.user);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-stone-200 dark:border-amber-500/[0.16] bg-white dark:bg-[#18171A] p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-stone-950 dark:text-white tracking-tight">
            Hourdrop P2P Poker Club
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
            Join USDT cash rings, All-In or Fold turbo tables, admin buy-in tournaments, or host passcode-protected freerolls funded from your Main Wallet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!user) onRequireAuth();
              else setCreateKind('tournament');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Trophy className="w-4 h-4" />
            <span>Create Tournament / Freeroll</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) onRequireAuth();
              else setCreateKind('cash');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-950 text-stone-800 dark:text-slate-200 hover:bg-stone-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Open Cash Table</span>
          </button>
        </div>
      </section>

      <section className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-lg">
          {(
            [
              { id: 'all', label: 'All Rooms' },
              { id: 'cash', label: 'Cash Tables' },
              { id: 'aof', label: 'All-In or Fold' },
              { id: 'tournament', label: 'Tournaments' },
              { id: 'promo', label: 'Official & Promo' },
            ] as { id: LobbyTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-stone-900 dark:bg-slate-800 text-amber-400'
                  : 'text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tables or share codes..."
            className="w-full rounded-lg border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-stone-950 dark:text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>
      </section>

      {filteredTables.length === 0 ? (
        <section className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#18171A] py-12 px-6 text-center">
          <p className="text-sm font-medium text-stone-800 dark:text-slate-200">No poker tables match this filter.</p>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTables.map((table) => {
            const isAof = table.variant === 'all_in_fold';
            return (
              <article
                key={table.id}
                className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#18171A] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-base font-semibold text-stone-950 dark:text-white truncate">
                          {table.name}
                        </h3>
                        {table.isPasscodeProtected && (
                          <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-stone-600 dark:text-slate-400">
                        {table.kind === 'tournament' ? 'Tournament' : 'Cash Table'} ·{' '}
                        <span className={isAof ? 'text-amber-500 font-medium' : ''}>
                          {isAof ? 'All-In or Fold' : "No-Limit Hold'em"}
                        </span>
                        {table.isOfficial && (
                          <> · <span className="text-emerald-500 font-medium">Official</span></>
                        )}
                        {table.isPromotional && (
                          <> · <span className="text-amber-500 font-medium">Promo</span></>
                        )}
                        {table.kind === 'tournament' && table.tournamentBuyIn === 0 && (
                          <> · <span className="text-emerald-400 font-medium">Freeroll</span></>
                        )}
                        {table.isPasscodeProtected && (
                          <> · <span className="text-amber-400 font-medium">Passcode</span></>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(table)}
                      title={`Copy share link (${table.shareCode})`}
                      className="p-2 rounded-lg border border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950 text-slate-400 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {table.promoNote && (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-300/90">{table.promoNote}</p>
                  )}

                  <div className="mt-4 pt-3 border-t border-stone-200/80 dark:border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-stone-500 dark:text-slate-500 block">
                        {table.kind === 'tournament' ? 'Buy-In / Pool' : 'Blinds (USDT)'}
                      </span>
                      <span className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900 dark:text-slate-200 block">
                        {table.kind === 'tournament'
                          ? `${table.tournamentBuyIn === 0 ? 'Free' : `$${table.tournamentBuyIn.toFixed(2)}`} · Pool $${table.prizePool.toFixed(2)}`
                          : `$${table.smallBlind.toFixed(2)} / $${table.bigBlind.toFixed(2)}`}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-stone-500 dark:text-slate-500 block">
                        {table.kind === 'tournament' ? 'Starting Chips' : 'Buy-In Range'}
                      </span>
                      <span className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900 dark:text-slate-200 block">
                        {table.kind === 'tournament'
                          ? table.startingStack.toLocaleString()
                          : `$${table.minBuyIn.toFixed(0)} – $${table.maxBuyIn.toFixed(0)}`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-200/80 dark:border-slate-800/80">
                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-stone-500 dark:text-slate-400">
                    <Users className="w-3.5 h-3.5" />
                    <span>{table.seatedCount}/{table.maxSeats}</span>
                    <span>· {table.shareCode}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void enterTableByIdOrCode(table.id)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-300 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Watch
                    </button>
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void handleQuickJoin(table)}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      {table.kind === 'tournament'
                        ? table.status === 'open'
                          ? 'Register'
                          : 'View'
                        : 'Buy In'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {activeTable && (
        <PokerTableView
          table={activeTable}
          user={user}
          onBackToLobby={() => setActiveTable(null)}
          onCopyShareLink={() => handleCopyShareLink(activeTable)}
          onTableMutated={(updatedTable, updatedTables, updatedUser) => {
            setActiveTable(updatedTable);
            if (updatedTables) setTables(updatedTables);
            if (updatedUser) onUserUpdate(updatedUser);
          }}
          onRequireAuth={onRequireAuth}
          onNotify={notify}
        />
      )}

      <PokerCreateModal
        open={createKind !== null}
        defaultKind={createKind ?? 'tournament'}
        user={user}
        onClose={() => setCreateKind(null)}
        onCreated={(createdTable, updatedTables, updatedUser) => {
          setTables(updatedTables);
          setActiveTable(createdTable);
          if (updatedUser) onUserUpdate(updatedUser);
          if (createdTable.kind === 'tournament') handleCopyShareLink(createdTable);
        }}
      />

      {buyInTarget && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-white">Buy In — {buyInTarget.name}</h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  Main Wallet: ${(user.balances.USDT || 0).toFixed(2)} USDT
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuyInTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCashBuyIn} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-lobby-buyin" className="block text-xs text-slate-300 mb-1.5">
                  Buy-In Amount (${buyInTarget.minBuyIn.toFixed(2)} – ${buyInTarget.maxBuyIn.toFixed(2)} USDT)
                </label>
                <input
                  id="pkr-lobby-buyin"
                  type="number"
                  step="0.5"
                  min={buyInTarget.minBuyIn}
                  max={buyInTarget.maxBuyIn}
                  value={buyInAmount}
                  onChange={(e) => setBuyInAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBuyInTarget(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  {joining ? 'Joining...' : 'Sit & Play'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passcodeTarget && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-800 p-6 text-slate-100">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-white flex items-center gap-2 truncate">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{passcodeTarget.name}</span>
                </h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  Buy-In: {passcodeTarget.tournamentBuyIn === 0 ? 'Free' : `$${passcodeTarget.tournamentBuyIn.toFixed(2)} USDT`} · Pool ${passcodeTarget.prizePool.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasscodeTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPasscodeJoin} className="mt-4 space-y-4">
              <div>
                <label htmlFor="pkr-lobby-passcode" className="block text-xs text-slate-300 mb-1.5">
                  Enter Tournament Passcode
                </label>
                <input
                  id="pkr-lobby-passcode"
                  type="password"
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Passcode set by tournament host"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              {joinError && <p className="text-xs text-rose-400">{joinError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasscodeTarget(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                >
                  {joining ? 'Joining...' : 'Unlock & Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-[60] flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
