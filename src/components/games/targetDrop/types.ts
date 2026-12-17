export interface TargetDropRound {
  id: string;
  betAmount: number;
  guessMultiplier: number;
  rolledMultiplier: number;
  payoutMultiplier: number;
  payoutAmount: number;
  closenessPct: number;
  isHit: boolean;
  isBullseye: boolean;
  zoneMin: number;
  zoneMax: number;
}
