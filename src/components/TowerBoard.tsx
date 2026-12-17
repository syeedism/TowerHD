import React from 'react';
import { Bomb, Diamond, Sparkles, Trophy, Wand2 } from 'lucide-react';
import {
  RISK_CONFIGS,
  formatCurrency,
  formatMultiplier,
  getMultiplierTable,
} from '../game/towerEngine';
import type { RiskLevel, RoundStatus } from '../types/game';

interface TowerBoardProps {
  risk: RiskLevel;
  onChangeRisk: (risk: RiskLevel) => void;
  status: RoundStatus;
  currentFloor: number; // 0..8 (0 = bottom floor ready to climb)
  picks: number[]; // tile index chosen on each cleared floor
  mineMap: number[][]; // revealed on won/lost
  betAmount: number;
  currentMultiplier: number;
  lastClearedFloor: number | null;
  onPickTile: (floorIndex: number, tileIndex: number) => void;
  onRandomPick: () => void;
  onCashOut: () => void;
  autoBetActive: boolean;
}

const RISK_ORDER: RiskLevel[] = ['low', 'medium', 'high', 'extreme'];

export const TowerBoard: React.FC<TowerBoardProps> = ({
  risk,
  onChangeRisk,
  status,
  currentFloor,
  picks,
  mineMap,
  betAmount,
  currentMultiplier,
  lastClearedFloor,
  onPickTile,
  onRandomPick,
  onCashOut,
  autoBetActive,
}) => {
  const cfg = RISK_CONFIGS[risk];
  const multipliers = getMultiplierTable(risk);
  const floorsDescending = Array.from(
    { length: cfg.totalFloors },
    (_, i) => cfg.totalFloors - 1 - i
  );
  const isPlaying = status === 'playing';
  const isResolved = status === 'won' || status === 'lost';

  return (
    <div
      data-testid="tower-board"
      data-status={status}
      className={`space-y-3 ${status === 'lost' ? 'animate-board-shake' : ''}`}
    >
      {/* Difficulty / Risk quick strip matching reference "Board 20 30 40..." */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-medium text-[#8E95A5] mr-1">Difficulty</span>
          {RISK_ORDER.map((r) => {
            const active = r === risk;
            return (
              <button
                key={r}
                type="button"
                disabled={isPlaying || autoBetActive}
                onClick={() => onChangeRisk(r)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                  active
                    ? r === 'extreme'
                      ? 'bg-[#D92D3A] text-white'
                      : 'bg-[#F5C438] text-[#0D0E12]'
                    : 'bg-[#1D202A] text-[#A4AAB8] hover:text-white hover:bg-[#252936]'
                }`}
              >
                {RISK_CONFIGS[r].label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs text-[#C5CAD6] tabular-nums">
          <span>
            Floor <strong className="text-[#F3F4F6]">{picks.length}/{cfg.totalFloors}</strong>
          </span>
          <span aria-hidden="true" className="text-[#3C4152]">·</span>
          <span>
            Mines <strong className="text-[#F5C438]">{cfg.minesPerRow}/{cfg.tilesPerRow}</strong>
          </span>
        </div>
      </div>

      {/* Instruction / Status Banner */}
      <div className="rounded-lg bg-[#1A1C24] border border-[#272B38] px-3.5 py-2 flex items-center justify-between gap-2 min-h-[40px]">
        {status === 'idle' && (
          <p className="text-xs text-[#9CA3AF]">
            Place a bet, then choose a safe tile on each floor to ascend the multiplier tower.
          </p>
        )}
        {status === 'playing' && (
          <>
            <p className="text-xs text-[#E5E7EB]">
              Select tile <span className="text-[#F5C438] font-semibold">1–{cfg.tilesPerRow}</span> on Floor {currentFloor + 1}
              {picks.length > 0 && (
                <span className="text-[#9CA3AF]">
                  {' '}· Secured <strong className="text-[#F5C438] font-mono tabular-nums">{formatMultiplier(currentMultiplier)}</strong>
                </span>
              )}
            </p>
            {!autoBetActive && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onRandomPick}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#242836] hover:bg-[#2E3345] text-[#F5C438] border border-[#353A4D] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" aria-hidden="true" />
                  <span>Auto Pick</span>
                </button>
                {picks.length > 0 && (
                  <button
                    type="button"
                    onClick={onCashOut}
                    className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#F5C438] text-[#0D0E12] hover:bg-[#FAD258] transition-colors whitespace-nowrap tabular-nums cursor-pointer"
                  >
                    Cash Out {formatCurrency(betAmount * currentMultiplier)}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {status === 'won' && (
          <div className="flex items-center justify-between w-full gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5C438]">
              <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
              Cashed Out at {formatMultiplier(currentMultiplier)}!
            </span>
            <span className="font-mono text-sm font-bold text-[#34D399] tabular-nums">
              +{formatCurrency(betAmount * currentMultiplier - betAmount)}
            </span>
          </div>
        )}
        {status === 'lost' && (
          <div className="flex items-center justify-between w-full gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6B76]">
              <Bomb className="w-4 h-4 shrink-0" aria-hidden="true" />
              Trap triggered on Floor {picks.length}
            </span>
            <span className="font-mono text-xs font-semibold text-[#FF6B76] tabular-nums">
              -{formatCurrency(betAmount)}
            </span>
          </div>
        )}
      </div>

      {/* Tower Grid (Floor 9 top -> Floor 1 bottom) */}
      <div className="space-y-1.5" role="region" aria-label="Tower climb grid">
        {floorsDescending.map((floorIdx) => {
          const floorNum = floorIdx + 1;
          const mult = multipliers[floorIdx];
          const isCurrentRow = isPlaying && floorIdx === currentFloor;
          const isClearedRow = floorIdx < picks.length && !(status === 'lost' && floorIdx === picks.length - 1);
          const isLostRow = status === 'lost' && floorIdx === picks.length - 1;
          const pickedCol = picks[floorIdx];
          const rowMines = mineMap[floorIdx] ?? [];
          const showFloatPopup = lastClearedFloor === floorIdx;

          return (
            <div
              key={floorIdx}
              data-floor={floorNum}
              className={`relative flex items-center gap-2 rounded-lg px-2 py-1.5 transition-all ${
                isCurrentRow
                  ? 'bg-[#211D14] animate-active-row'
                  : isClearedRow
                  ? 'bg-[#1A1A1F]/90 border border-[#E56B1F]/30'
                  : isLostRow
                  ? 'bg-[#241418] border border-[#D92D3A]/45'
                  : 'bg-[#12141A]/75 border border-[#1E212C]'
              }`}
            >
              {/* Multiplier Column */}
              <div className="w-16 sm:w-20 shrink-0 flex items-center justify-between pr-1">
                <span className="text-[11px] font-medium text-[#6F7687] tabular-nums">
                  F{floorNum}
                </span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isCurrentRow
                      ? 'text-[#F5C438]'
                      : isClearedRow
                      ? 'text-[#E56B1F]'
                      : isLostRow
                      ? 'text-[#FF6B76]'
                      : 'text-[#8E95A5]'
                  }`}
                >
                  {formatMultiplier(mult)}
                </span>
              </div>

              {/* Tiles in this floor */}
              <div
                className="flex-1 grid gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${cfg.tilesPerRow}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: cfg.tilesPerRow }, (_, colIdx) => {
                  const isPicked = pickedCol === colIdx;
                  const isMine = rowMines.includes(colIdx);
                  const revealedSafePick =
                    isPicked && (isClearedRow || (status === 'won' && floorIdx < picks.length));
                  const revealedMineHit = isPicked && isLostRow;
                  const revealedBoardEndMine = isResolved && !isPicked && isMine;
                  const revealedBoardEndSafe = isResolved && !isPicked && !isMine;

                  let tileStyle =
                    'bg-[#1B1E27] border-[#2A2E3D] text-[#7D8596] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_0_#0D0F14]';
                  if (isCurrentRow) {
                    tileStyle =
                      'bg-[#222634] border-[#F5C438]/55 text-[#F5C438] hover:bg-[#2A2E3E] hover:border-[#F5C438] hover:-translate-y-0.5 shadow-[inset_0_1px_0_rgba(245,196,56,0.18),0_3px_0_#111319]';
                  } else if (revealedSafePick) {
                    tileStyle =
                      'bg-gradient-to-b from-[#EB7324] to-[#C95814] border-[#FF9B52] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_2px_8px_rgba(229,107,31,0.45)] animate-tile-pop';
                  } else if (revealedMineHit) {
                    tileStyle =
                      'bg-gradient-to-b from-[#E13643] to-[#A61C27] border-[#FF737E] text-white shadow-[0_2px_12px_rgba(217,45,58,0.5)] animate-mine-shake';
                  } else if (revealedBoardEndMine) {
                    tileStyle =
                      'bg-[#23151A] border-[#D92D3A]/45 text-[#FF6B76]/85';
                  } else if (revealedBoardEndSafe) {
                    tileStyle =
                      'bg-[#181C22] border-[#2A333D] text-[#66B89A]/70';
                  }

                  return (
                    <button
                      key={colIdx}
                      type="button"
                      disabled={!isCurrentRow || autoBetActive}
                      onClick={() => onPickTile(floorIdx, colIdx)}
                      aria-label={`Floor ${floorNum} Tile ${colIdx + 1}${
                        revealedSafePick
                          ? ' safe'
                          : revealedMineHit || revealedBoardEndMine
                          ? ' mine'
                          : ''
                      }`}
                      className={`relative h-9 sm:h-11 rounded-lg border flex items-center justify-center transition-all duration-150 cursor-pointer disabled:cursor-default ${tileStyle}`}
                    >
                      {/* Corner diamond pip matching reference active tiles */}
                      {revealedSafePick && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-white rotate-45 rounded-[1px]"
                        />
                      )}

                      {revealedSafePick && (
                        <Diamond className="w-4 h-4 fill-white/25 text-white" aria-hidden="true" />
                      )}

                      {revealedMineHit && (
                        <Bomb className="w-4 h-4 text-white" aria-hidden="true" />
                      )}

                      {revealedBoardEndMine && (
                        <Bomb className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                      )}

                      {revealedBoardEndSafe && (
                        <Diamond className="w-3.5 h-3.5 opacity-55" aria-hidden="true" />
                      )}

                      {isCurrentRow && (
                        <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold">
                          <Sparkles className="w-3 h-3 opacity-80" aria-hidden="true" />
                          <span>{colIdx + 1}</span>
                        </span>
                      )}

                      {!isCurrentRow &&
                        !revealedSafePick &&
                        !revealedMineHit &&
                        !revealedBoardEndMine &&
                        !revealedBoardEndSafe && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#313646]" aria-hidden="true" />
                        )}
                    </button>
                  );
                })}
              </div>

              {/* Floating Multiplier Pop on Safe Climb */}
              {showFloatPopup && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 -top-2 z-20 px-2 py-0.5 rounded bg-[#F5C438] text-[#0D0E12] font-mono text-xs font-bold shadow-lg animate-float-up"
                >
                  {formatMultiplier(mult)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
