import { useState, useEffect } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { verifyBetInBrowser } from '../lib/fairness';
import type { BetRecord, ChronoDropRisk, ChronoDropRows, ClientUser, GameType } from '../types';

interface ProvablyFairModalProps {
  open: boolean;
  onClose: () => void;
  user: ClientUser | null;
  onUserUpdate: (u: ClientUser) => void;
  inspectBet: BetRecord | null;
  onBetsUpdate?: (bets: BetRecord[]) => void;
}

export function ProvablyFairModal({
  open,
  onClose,
  user,
  onUserUpdate,
  inspectBet,
  onBetsUpdate,
}: ProvablyFairModalProps) {
  const [clientSeedInput, setClientSeedInput] = useState('');
  const [seedMessage, setSeedMessage] = useState('');
  const [seedError, setSeedError] = useState('');
  const [rotating, setRotating] = useState(false);

  // Verifier fields
  const [vGame, setVGame] = useState<GameType>('dice');
  const [vServerSeed, setVServerSeed] = useState('');
  const [vServerHash, setVServerHash] = useState('');
  const [vClientSeed, setVClientSeed] = useState('');
  const [vNonce, setVNonce] = useState('0');
  const [vMinesCount, setVMinesCount] = useState('3');
  const [vTowerDiff, setVTowerDiff] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [vAureliaRisk, setVAureliaRisk] = useState<'low' | 'medium' | 'high' | 'extreme'>('medium');
  const [vChronoRisk, setVChronoRisk] = useState<ChronoDropRisk>('balanced');
  const [vChronoRows, setVChronoRows] = useState<ChronoDropRows>(12);
  const [vCoinCount, setVCoinCount] = useState(1);
  const [vTargetGuess, setVTargetGuess] = useState('2.00');
  const [vHouseEdge, setVHouseEdge] = useState('1');
  const [vBoardSize, setVBoardSize] = useState('40');
  const [verifyOutput, setVerifyOutput] = useState<{
    hashMatches: boolean;
    computedHash: string;
    computedOutcome: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setClientSeedInput(user.fairness.clientSeed);
    }
  }, [user?.fairness.clientSeed]);

  useEffect(() => {
    if (inspectBet) {
      setVGame(inspectBet.game);
      setVServerHash(inspectBet.serverSeedHash);
      setVServerSeed(inspectBet.serverSeedRevealed || '');
      setVClientSeed(inspectBet.clientSeed);
      setVNonce(String(inspectBet.nonce));
      if (inspectBet.game === 'mines' && typeof inspectBet.gameData.minesCount === 'number') {
        setVMinesCount(String(inspectBet.gameData.minesCount));
      }
      if (inspectBet.game === 'tower' && typeof inspectBet.gameData.difficulty === 'string') {
        setVTowerDiff(inspectBet.gameData.difficulty as 'easy' | 'medium' | 'hard');
      }
      if (inspectBet.game === 'aurelia_keno' && typeof inspectBet.gameData.boardSize === 'number') {
        setVBoardSize(String(inspectBet.gameData.boardSize));
      }
      if (inspectBet.game === 'aurelia_tower' && typeof inspectBet.gameData.risk === 'string') {
        setVAureliaRisk(inspectBet.gameData.risk as 'low' | 'medium' | 'high' | 'extreme');
      }
      if (inspectBet.game === 'chrono_drop') {
        if (typeof inspectBet.gameData.risk === 'string') {
          setVChronoRisk(inspectBet.gameData.risk as ChronoDropRisk);
        }
        if (inspectBet.gameData.rows === 8 || inspectBet.gameData.rows === 12 || inspectBet.gameData.rows === 16) {
          setVChronoRows(inspectBet.gameData.rows);
        }
      }
      if (inspectBet.game === 'coin_flip' && typeof inspectBet.gameData.coinCount === 'number') {
        setVCoinCount(Math.min(5, Math.max(1, Math.floor(inspectBet.gameData.coinCount))));
      }
      if (inspectBet.game === 'target_drop' && typeof inspectBet.gameData.guessMultiplier === 'number') {
        setVTargetGuess(inspectBet.gameData.guessMultiplier.toFixed(2));
      }
      if (typeof inspectBet.gameData.houseEdge === 'number') {
        setVHouseEdge(String(inspectBet.gameData.houseEdge));
      } else {
        setVHouseEdge('1');
      }
      setVerifyOutput(null);
    }
  }, [inspectBet]);

  if (!open) return null;

  const handleUpdateClientSeed = async () => {
    setSeedError('');
    setSeedMessage('');
    try {
      const res = await apiRequest<{ user: ClientUser }>('/api/fairness/client-seed', {
        method: 'POST',
        body: JSON.stringify({ clientSeed: clientSeedInput }),
      });
      onUserUpdate(res.user);
      setSeedMessage('Client seed updated.');
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Failed to update client seed.');
    }
  };

  const handleRotateServerSeed = async () => {
    setSeedError('');
    setSeedMessage('');
    setRotating(true);
    try {
      const res = await apiRequest<{
        revealedServerSeed: string;
        revealedServerSeedHash: string;
        user: ClientUser;
        recentBets: BetRecord[];
      }>('/api/fairness/rotate', { method: 'POST' });
      onUserUpdate(res.user);
      if (onBetsUpdate && res.recentBets) {
        onBetsUpdate(res.recentBets);
      }
      setSeedMessage(`Rotated! Revealed previous server seed: ${res.revealedServerSeed.slice(0, 16)}...`);
      if (vServerHash === res.revealedServerSeedHash) {
        setVServerSeed(res.revealedServerSeed);
      }
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Failed to rotate server seed.');
    } finally {
      setRotating(false);
    }
  };

  const handleRunVerify = async () => {
    if (!vServerSeed.trim() || !vServerHash.trim()) return;
    const result = await verifyBetInBrowser({
      game: vGame,
      serverSeed: vServerSeed.trim(),
      serverSeedHash: vServerHash.trim(),
      clientSeed: vClientSeed.trim(),
      nonce: Number(vNonce) || 0,
      minesCount: Number(vMinesCount) || 3,
      towerDifficulty: vTowerDiff,
      aureliaTowerRisk: vAureliaRisk,
      chronoRisk: vChronoRisk,
      chronoRows: vChronoRows,
      coinCount: vCoinCount,
      targetGuess: Number(vTargetGuess) || 2,
      houseEdge: Number(vHouseEdge) || 1,
      boardSize: Number(vBoardSize) || 40,
    });
    setVerifyOutput(result);
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/75 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.16] rounded-xl shadow-2xl overflow-hidden my-auto">
        <div className="h-[2.5px] valence-tricolor-bar" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-amber-500/[0.12]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-white">Provably Fair Verification</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-white/[0.06]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6 max-h-[80vh] overflow-y-auto">
          {user && (
            <div className="space-y-3 bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active Seed Pair</h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Nonce: {user.fairness.nonce}
                </span>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Active Server Seed Hash (SHA-256 Pre-Committed)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={user.fairness.serverSeedHash}
                    className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300"
                  />
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={handleRotateServerSeed}
                    className="px-3 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Rotate & Reveal
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Client Seed</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={clientSeedInput}
                    onChange={(e) => setClientSeedInput(e.target.value)}
                    className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleUpdateClientSeed}
                    className="px-3 py-2 rounded-lg bg-stone-200 hover:bg-stone-300 dark:bg-[#221F25] dark:hover:bg-[#2B2730] border border-stone-300 dark:border-amber-500/[0.16] text-xs font-medium text-stone-800 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Save Seed
                  </button>
                </div>
              </div>

              {seedMessage && <p className="text-xs text-blue-600 dark:text-blue-400">{seedMessage}</p>}
              {seedError && <p className="text-xs text-red-600 dark:text-red-400">{seedError}</p>}

              {user.fairness.history.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">Revealed Previous Seeds</p>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {user.fairness.history.slice(0, 5).map((h) => (
                      <div
                        key={h.serverSeedHash}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono bg-white dark:bg-[#18171A] px-2.5 py-1.5 rounded border border-stone-200 dark:border-amber-500/[0.14]"
                      >
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          Seed: {h.serverSeed.slice(0, 18)}...
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setVServerSeed(h.serverSeed);
                            setVServerHash(h.serverSeedHash);
                            setVClientSeed(h.clientSeed);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Load in Verifier
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3 bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">In-Browser Outcome Verifier</h3>
            {inspectBet && (
              <div className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-lg px-3 py-2">
                Inspecting <span className="font-semibold capitalize text-slate-900 dark:text-white">{inspectBet.game.replace(/_/g, ' ')}</span> bet{' '}
                <span className="font-mono text-slate-500 dark:text-slate-400">#{inspectBet.id}</span> — {inspectBet.summary}
                {!inspectBet.serverSeedRevealed && (
                  <span className="block text-[11px] text-yellow-700 dark:text-yellow-400 mt-1">
                    Rotate your active server seed above to reveal the unhashed server seed for this round.
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Game</label>
                <select
                  value={vGame}
                  onChange={(e) => setVGame(e.target.value as GameType)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="mines">Mines</option>
                  <option value="dice">Dice</option>
                  <option value="tower">Tower</option>
                  <option value="chrono_drop">ChronoDrop</option>
                  <option value="coin_flip">Coin Flip</option>
                  <option value="target_drop">Target Drop</option>
                  <option value="aurelia_tower">Aurelia Tower</option>
                  <option value="limbo">Limbo</option>
                  <option value="keno">Keno</option>
                  <option value="crash">Crash</option>
                  <option value="slide">Slide</option>
                  <option value="color_game">Color Game</option>
                  <option value="blackjack">Blackjack</option>
                  <option value="baccarat">Baccarat</option>
                  <option value="sands_of_amun">Sands of Amun</option>
                  <option value="ludo">PvP Ludo</option>
                  <option value="poker">PvP Poker</option>
                  <option value="aurelia_keno">Aurelia Keno</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Nonce</label>
                <input
                  type="number"
                  value={vNonce}
                  onChange={(e) => setVNonce(e.target.value)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {vGame === 'mines' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Mines Count</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={vMinesCount}
                  onChange={(e) => setVMinesCount(e.target.value)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            )}

            {vGame === 'tower' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Tower Difficulty</label>
                <select
                  value={vTowerDiff}
                  onChange={(e) => setVTowerDiff(e.target.value as 'easy' | 'medium' | 'hard')}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="easy">Easy (1 trap)</option>
                  <option value="medium">Medium (2 traps)</option>
                  <option value="hard">Hard (3 traps)</option>
                </select>
              </div>
            )}

            {vGame === 'aurelia_keno' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Board Size</label>
                <select
                  value={vBoardSize}
                  onChange={(e) => setVBoardSize(e.target.value)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  {[20, 30, 40, 50, 60, 70, 90].map((n) => (
                    <option key={n} value={n}>{n} numbers</option>
                  ))}
                </select>
              </div>
            )}

            {vGame === 'aurelia_tower' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Aurelia Tower Risk</label>
                <select
                  value={vAureliaRisk}
                  onChange={(e) => setVAureliaRisk(e.target.value as 'low' | 'medium' | 'high' | 'extreme')}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="low">Low (4 cols · 1 trap)</option>
                  <option value="medium">Medium (3 cols · 1 trap)</option>
                  <option value="high">High (2 cols · 1 trap)</option>
                  <option value="extreme">Extreme (3 cols · 2 traps)</option>
                </select>
              </div>
            )}

            {vGame === 'chrono_drop' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">ChronoDrop Risk</label>
                  <select
                    value={vChronoRisk}
                    onChange={(e) => setVChronoRisk(e.target.value as ChronoDropRisk)}
                    className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="steady">Steady</option>
                    <option value="balanced">Balanced</option>
                    <option value="surge">Surge</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Chamber Rows</label>
                  <select
                    value={vChronoRows}
                    onChange={(e) => setVChronoRows(Number(e.target.value) as ChronoDropRows)}
                    className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  >
                    <option value={8}>8 Rows</option>
                    <option value={12}>12 Rows</option>
                    <option value={16}>16 Rows</option>
                  </select>
                </div>
              </div>
            )}
            {vGame === 'target_drop' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Guess Multiplier (x)</label>
                <input
                  type="number"
                  min={1.1}
                  max={100}
                  step={0.01}
                  value={vTargetGuess}
                  onChange={(e) => setVTargetGuess(e.target.value)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            )}
            {vGame === 'coin_flip' && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Coins Flipped</label>
                <select
                  value={vCoinCount}
                  onChange={(e) => setVCoinCount(Number(e.target.value))}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'coin' : 'coins'}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {(vGame === 'limbo' || vGame === 'crash' || vGame === 'slide' || vGame === 'chrono_drop' || vGame === 'coin_flip' || vGame === 'target_drop') && (
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">House Edge (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  max={25}
                  value={vHouseEdge}
                  onChange={(e) => setVHouseEdge(e.target.value)}
                  className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Revealed Server Seed</label>
              <input
                type="text"
                value={vServerSeed}
                onChange={(e) => setVServerSeed(e.target.value)}
                placeholder="Paste revealed hex server seed"
                className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Committed Server Seed Hash</label>
              <input
                type="text"
                value={vServerHash}
                onChange={(e) => setVServerHash(e.target.value)}
                placeholder="SHA-256 hash"
                className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Client Seed</label>
              <input
                type="text"
                value={vClientSeed}
                onChange={(e) => setVClientSeed(e.target.value)}
                className="w-full bg-white dark:bg-[#18171A] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleRunVerify}
              disabled={!vServerSeed.trim() || !vServerHash.trim()}
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs transition-all disabled:opacity-40 cursor-pointer"
            >
              Verify HMAC-SHA256 Outcome
            </button>

            {verifyOutput && (
              <div className="p-3 rounded-lg bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] space-y-1.5 text-xs font-mono">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      verifyOutput.hashMatches
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  />
                  <span
                    className={
                      verifyOutput.hashMatches
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-red-600 dark:text-red-400'
                    }
                  >
                    {verifyOutput.hashMatches
                      ? 'SHA-256(serverSeed) matches committed hash'
                      : 'Hash mismatch — check server seed'}
                  </span>
                </div>
                <div className="text-slate-700 dark:text-slate-200 break-all">{verifyOutput.computedOutcome}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
