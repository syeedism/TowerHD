import React, { useEffect, useState } from 'react';
import { Bomb, CheckCircle2, Diamond, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  RISK_CONFIGS,
  generateFullBoardMines,
  sha256Hex,
} from '../game/towerEngine';
import type { ProvablyFairSeeds, RiskLevel, RoundHistoryItem } from '../types/game';

interface ProvablyFairModalProps {
  open: boolean;
  onClose: () => void;
  seeds: ProvablyFairSeeds;
  onChangeClientSeed: (clientSeed: string) => void;
  onRotateServerSeed: () => void;
  isPlaying: boolean;
  initialRound?: RoundHistoryItem | null;
}

export const ProvablyFairModal: React.FC<ProvablyFairModalProps> = ({
  open,
  onClose,
  seeds,
  onChangeClientSeed,
  onRotateServerSeed,
  isPlaying,
  initialRound,
}) => {
  const [tab, setTab] = useState<'seeds' | 'verify'>(initialRound ? 'verify' : 'seeds');
  const [clientInput, setClientInput] = useState(seeds.clientSeed);

  // Verifier fields
  const [verifyServerSeed, setVerifyServerSeed] = useState(
    initialRound?.serverSeed ?? seeds.previousServerSeed ?? ''
  );
  const [verifyClientSeed, setVerifyClientSeed] = useState(
    initialRound?.clientSeed ?? seeds.clientSeed
  );
  const [verifyNonce, setVerifyNonce] = useState(initialRound?.nonce ?? Math.max(1, seeds.nonce - 1));
  const [verifyRisk, setVerifyRisk] = useState<RiskLevel>(initialRound?.risk ?? 'medium');
  const [computedHash, setComputedHash] = useState<string>('');
  const [verifiedBoard, setVerifiedBoard] = useState<number[][] | null>(null);

  useEffect(() => {
    setClientInput(seeds.clientSeed);
  }, [seeds.clientSeed]);

  useEffect(() => {
    if (initialRound) {
      setTab('verify');
      setVerifyServerSeed(initialRound.serverSeed);
      setVerifyClientSeed(initialRound.clientSeed);
      setVerifyNonce(initialRound.nonce);
      setVerifyRisk(initialRound.risk);
    }
  }, [initialRound]);

  useEffect(() => {
    if (!open || !verifyServerSeed.trim()) {
      setVerifiedBoard(null);
      setComputedHash('');
      return;
    }

    let cancelled = false;
    const runVerify = async () => {
      const [hash, board] = await Promise.all([
        sha256Hex(verifyServerSeed.trim()),
        generateFullBoardMines(
          verifyServerSeed.trim(),
          verifyClientSeed,
          verifyNonce,
          verifyRisk
        ),
      ]);
      if (!cancelled) {
        setComputedHash(hash);
        setVerifiedBoard(board);
      }
    };
    void runVerify();
    return () => {
      cancelled = true;
    };
  }, [open, verifyServerSeed, verifyClientSeed, verifyNonce, verifyRisk]);

  if (!open) return null;

  const cfg = RISK_CONFIGS[verifyRisk];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pf-modal-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-2xl bg-[#15171D] border border-[#2B2F3D] shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#242834] bg-[#191C24]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#F5C438]" aria-hidden="true" />
            <h2 id="pf-modal-title" className="text-base font-bold text-[#F3F4F6]">
              Provably Fair Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Provably Fair modal"
            className="w-8 h-8 rounded-lg bg-[#222632] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-5 pt-3.5">
          <button
            type="button"
            onClick={() => setTab('seeds')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'seeds'
                ? 'bg-[#F5C438] text-[#0D0E12]'
                : 'bg-[#1D202A] text-[#A4AAB8] hover:text-white'
            }`}
          >
            Active Seeds
          </button>
          <button
            type="button"
            onClick={() => setTab('verify')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'verify'
                ? 'bg-[#F5C438] text-[#0D0E12]'
                : 'bg-[#1D202A] text-[#A4AAB8] hover:text-white'
            }`}
          >
            Board Verifier
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {tab === 'seeds' ? (
            <>
              <p className="text-[#9CA3AF] leading-relaxed">
                Every tower floor is deterministically derived using{' '}
                <code className="text-[#F5C438] font-mono">
                  HMAC-SHA256(serverSeed, clientSeed:nonce:tower:risk:floor)
                </code>
                . Rotating your server seed reveals the previous unhashed seed for audit.
              </p>

              <div className="space-y-1.5">
                <span className="text-[#9CA3AF] font-medium block">
                  Active Server Seed Hash (SHA-256)
                </span>
                <div className="p-2.5 rounded-lg bg-[#101217] border border-[#252936] font-mono text-[11px] text-[#E5E7EB] break-all">
                  {seeds.serverSeedHash}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="pf-client-seed" className="text-[#9CA3AF] font-medium block">
                    Client Seed
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="pf-client-seed"
                      type="text"
                      disabled={isPlaying}
                      value={clientInput}
                      onChange={(e) => setClientInput(e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6] disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={isPlaying || !clientInput.trim()}
                      onClick={() => onChangeClientSeed(clientInput.trim())}
                      className="px-3 h-9 rounded-lg bg-[#222634] hover:bg-[#2C3142] text-[#F5C438] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[#9CA3AF] font-medium block">Current Nonce</span>
                  <div className="h-9 px-3 rounded-lg bg-[#101217] border border-[#252936] font-mono font-bold text-[#F5C438] flex items-center tabular-nums">
                    {seeds.nonce}
                  </div>
                </div>
              </div>

              {seeds.previousServerSeed && (
                <div className="rounded-lg bg-[#11131A] border border-[#2B303F] p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#34D399]">
                      Last Revealed Server Seed
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVerifyServerSeed(seeds.previousServerSeed!);
                        setTab('verify');
                      }}
                      className="text-[#F5C438] hover:underline font-medium cursor-pointer"
                    >
                      Inspect in Verifier
                    </button>
                  </div>
                  <div className="font-mono text-[11px] text-[#C5CAD6] break-all">
                    {seeds.previousServerSeed}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={isPlaying}
                onClick={onRotateServerSeed}
                className="w-full h-10 rounded-lg bg-[#E56B1F] hover:bg-[#F07A2E] text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Rotate & Reveal Server Seed</span>
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="verify-server-seed" className="text-[#9CA3AF] font-medium block">
                    Revealed Server Seed
                  </label>
                  <input
                    id="verify-server-seed"
                    type="text"
                    value={verifyServerSeed}
                    onChange={(e) => setVerifyServerSeed(e.target.value)}
                    placeholder="Paste unhashed server seed hex..."
                    className="w-full h-9 px-3 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="verify-client-seed" className="text-[#9CA3AF] font-medium block">
                    Client Seed
                  </label>
                  <input
                    id="verify-client-seed"
                    type="text"
                    value={verifyClientSeed}
                    onChange={(e) => setVerifyClientSeed(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="verify-nonce" className="text-[#9CA3AF] font-medium block">
                      Nonce
                    </label>
                    <input
                      id="verify-nonce"
                      type="number"
                      min={1}
                      value={verifyNonce}
                      onChange={(e) => setVerifyNonce(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none font-mono text-[#F3F4F6] tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="verify-risk" className="text-[#9CA3AF] font-medium block">
                      Risk
                    </label>
                    <select
                      id="verify-risk"
                      value={verifyRisk}
                      onChange={(e) => setVerifyRisk(e.target.value as RiskLevel)}
                      className="w-full h-9 px-2 rounded-lg bg-[#101217] border border-[#282C38] focus:border-[#F5C438] focus:outline-none text-[#F3F4F6]"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="extreme">Extreme</option>
                    </select>
                  </div>
                </div>
              </div>

              {computedHash && (
                <div className="rounded-lg bg-[#101217] border border-[#252936] p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[#34D399] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Derived SHA-256 Commitment</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#C5CAD6] break-all">
                    {computedHash}
                  </div>
                </div>
              )}

              {verifiedBoard && (
                <div className="space-y-1.5">
                  <span className="text-[#9CA3AF] font-medium block">
                    Verified 9-Floor Outcome Map
                  </span>
                  <div className="space-y-1 rounded-lg bg-[#101217] border border-[#242834] p-2.5">
                    {Array.from({ length: cfg.totalFloors }, (_, i) => cfg.totalFloors - 1 - i).map(
                      (floorIdx) => {
                        const rowMines = verifiedBoard[floorIdx] ?? [];
                        return (
                          <div key={floorIdx} className="flex items-center gap-2">
                            <span className="w-7 font-mono text-[11px] text-[#8E95A5]">
                              F{floorIdx + 1}
                            </span>
                            <div
                              className="flex-1 grid gap-1"
                              style={{ gridTemplateColumns: `repeat(${cfg.tilesPerRow}, 1fr)` }}
                            >
                              {Array.from({ length: cfg.tilesPerRow }, (_, col) => {
                                const isMine = rowMines.includes(col);
                                return (
                                  <div
                                    key={col}
                                    className={`h-6 rounded flex items-center justify-center border ${
                                      isMine
                                        ? 'bg-[#29151B] border-[#D92D3A]/60 text-[#FF6B76]'
                                        : 'bg-[#17211F] border-[#34D399]/35 text-[#34D399]'
                                    }`}
                                  >
                                    {isMine ? (
                                      <Bomb className="w-3 h-3" aria-hidden="true" />
                                    ) : (
                                      <Diamond className="w-3 h-3" aria-hidden="true" />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
