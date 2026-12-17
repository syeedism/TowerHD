import type { AureliaTowerRisk, BetRecord } from '../../../types';

export const AURELIA_FLOORS = 9;

export interface AureliaRiskConfig {
  id: AureliaTowerRisk;
  label: string;
  cols: number;
  bombs: number;
  safe: number;
  tagline: string;
}

export const AURELIA_RISK_CONFIGS: Record<AureliaTowerRisk, AureliaRiskConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    cols: 4,
    bombs: 1,
    safe: 3,
    tagline: '3/4 safe · Steady climb',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    cols: 3,
    bombs: 1,
    safe: 2,
    tagline: '2/3 safe · Balanced odds',
  },
  high: {
    id: 'high',
    label: 'High',
    cols: 2,
    bombs: 1,
    safe: 1,
    tagline: '1/2 safe · High tension',
  },
  extreme: {
    id: 'extreme',
    label: 'Extreme',
    cols: 3,
    bombs: 2,
    safe: 1,
    tagline: '1/3 safe · Jackpot ascent',
  },
};

export function getAureliaFloorMultiplier(
  risk: AureliaTowerRisk,
  clearedFloorsCount: number,
  houseEdgePercent = 1
): number {
  if (clearedFloorsCount <= 0) return 1;
  const cfg = AURELIA_RISK_CONFIGS[risk];
  const clampedEdge = Math.min(25, Math.max(0.1, Number(houseEdgePercent) || 1));
  const rtp = (100 - clampedEdge) / 100;
  const stepRatio = cfg.cols / cfg.safe;
  const raw = rtp * Math.pow(stepRatio, clearedFloorsCount);
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

export function getAureliaMultiplierTable(
  risk: AureliaTowerRisk,
  houseEdgePercent = 1
): { floor: number; multiplier: number }[] {
  return Array.from({ length: AURELIA_FLOORS }, (_, idx) => {
    const floor = idx + 1;
    return {
      floor,
      multiplier: getAureliaFloorMultiplier(risk, floor, houseEdgePercent),
    };
  });
}

export type AutoBetStrategy = 'random' | 'fixed' | 'zigzag';

export interface AutoBetConfig {
  roundsLimit: number; // 0 = infinite
  targetFloor: number; // 1..9
  strategy: AutoBetStrategy;
  fixedCol: number;
  onWinMode: 'reset' | 'increase';
  onWinIncreasePct: number;
  onLossMode: 'reset' | 'increase';
  onLossIncreasePct: number;
  stopOnProfit: number; // 0 = disabled
  stopOnLoss: number; // 0 = disabled
}

export interface AutoBetProgress {
  roundsPlayed: number;
  sessionProfit: number;
}

export interface LiveRoundEntry {
  id: string;
  risk: AureliaTowerRisk;
  betAmount: number;
  multiplier: number;
  payout: number;
  profit: number;
  won: boolean;
  floorsCleared: number;
  timestamp: number;
  betRecord?: BetRecord;
}

export function computeNextAutoBetAmount(
  baseBet: number,
  currentBet: number,
  lastWon: boolean,
  config: Pick<AutoBetConfig, 'onWinMode' | 'onWinIncreasePct' | 'onLossMode' | 'onLossIncreasePct'>,
  maxBalance: number
): number {
  const safeBase = Math.max(0.01, Number(baseBet) || 0.01);
  let next = currentBet;

  if (lastWon) {
    if (config.onWinMode === 'reset') {
      next = safeBase;
    } else {
      const pct = Math.max(0, Number(config.onWinIncreasePct) || 0);
      next = currentBet * (1 + pct / 100);
    }
  } else {
    if (config.onLossMode === 'reset') {
      next = safeBase;
    } else {
      const pct = Math.max(0, Number(config.onLossIncreasePct) || 0);
      next = currentBet * (1 + pct / 100);
    }
  }

  const rounded = Math.max(0.01, Math.round(next * 10000) / 10000);
  if (maxBalance > 0 && rounded > maxBalance) {
    return rounded;
  }
  return rounded;
}

export function shouldStopAutoBet(
  config: Pick<AutoBetConfig, 'roundsLimit' | 'stopOnProfit' | 'stopOnLoss'>,
  progress: AutoBetProgress,
  nextBetAmount: number,
  availableBalance: number
): { stop: boolean; reason?: string } {
  if (config.roundsLimit > 0 && progress.roundsPlayed >= config.roundsLimit) {
    return { stop: true, reason: `Completed ${config.roundsLimit} auto rounds.` };
  }
  if (config.stopOnProfit > 0 && progress.sessionProfit >= config.stopOnProfit) {
    return { stop: true, reason: `Stop-on-profit target (+$${config.stopOnProfit.toFixed(2)}) reached.` };
  }
  if (config.stopOnLoss > 0 && progress.sessionProfit <= -config.stopOnLoss) {
    return { stop: true, reason: `Stop-on-loss limit (-$${config.stopOnLoss.toFixed(2)}) reached.` };
  }
  if (nextBetAmount > availableBalance + 1e-8) {
    return { stop: true, reason: 'Insufficient balance in selected wallet for next bet.' };
  }
  return { stop: false };
}

export function pickAutoTileForFloor(
  risk: AureliaTowerRisk,
  floorIdx: number,
  strategy: AutoBetStrategy,
  fixedCol: number,
  rng: () => number = Math.random
): number {
  const { cols } = AURELIA_RISK_CONFIGS[risk];
  if (strategy === 'fixed') {
    return Math.max(0, Math.min(cols - 1, Math.floor(fixedCol)));
  }
  if (strategy === 'zigzag') {
    return floorIdx % cols;
  }
  return Math.max(0, Math.min(cols - 1, Math.floor(rng() * cols)));
}
