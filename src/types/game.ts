export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export type PanelId = 'board' | 'bet' | 'auto' | 'stats';

export interface FloatingPosition {
  x: number;
  y: number;
  width?: number;
  height?: number;
  zIndex: number;
}

export interface PanelLayoutState {
  floating: Record<PanelId, boolean>;
  visible: Record<PanelId, boolean>;
  positions: Record<PanelId, FloatingPosition>;
}

export type RoundStatus = 'idle' | 'playing' | 'won' | 'lost';

export interface ProvablyFairSeeds {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  previousServerSeed?: string;
  previousServerSeedHash?: string;
}

export interface RoundHistoryItem {
  id: string;
  timestamp: number;
  risk: RiskLevel;
  betAmount: number;
  floorsCleared: number;
  totalFloors: number;
  multiplier: number;
  payout: number;
  profit: number;
  won: boolean;
  serverSeedHash: string;
  serverSeed: string; // revealed or active reference stored locally for verifier
  clientSeed: string;
  nonce: number;
  mineMap: number[][]; // mines per floor [floor0..floor8]
  picks: number[]; // tile index picked per floor
}

export interface SessionStats {
  totalBets: number;
  wins: number;
  losses: number;
  wagered: number;
  netProfit: number;
  bestMultiplier: number;
  bestPayout: number;
  profitHistory: number[]; // cumulative profit after each round, starting with 0
}

export type AdjustmentMode = 'reset' | 'increase';

export interface AutoBetConfig {
  enabled: boolean;
  totalRounds: number; // 0 = infinite
  targetFloor: number; // 1..9
  tileStrategy: 'random' | 'fixed' | 'pattern';
  fixedCol: number;
  patternCols: number[]; // length 9
  onWinMode: AdjustmentMode;
  onWinPercent: number;
  onLossMode: AdjustmentMode;
  onLossPercent: number;
  stopOnProfit: number; // 0 = disabled
  stopOnLoss: number; // 0 = disabled
}

export interface AudioSettings {
  muted: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
}
