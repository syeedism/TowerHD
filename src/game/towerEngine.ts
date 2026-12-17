import type { AutoBetConfig, RiskLevel } from '../types/game';

export interface RiskConfig {
  id: RiskLevel;
  label: string;
  subtitle: string;
  tilesPerRow: number;
  minesPerRow: number;
  totalFloors: number;
}

export const TOTAL_FLOORS = 9;
export const HOUSE_EDGE = 0.02; // 2% edge -> 98% RTP

export const RISK_CONFIGS: Record<RiskLevel, RiskConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    subtitle: 'Steady climb · 3 safe of 4',
    tilesPerRow: 4,
    minesPerRow: 1,
    totalFloors: TOTAL_FLOORS,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    subtitle: 'Balanced odds · 2 safe of 3',
    tilesPerRow: 3,
    minesPerRow: 1,
    totalFloors: TOTAL_FLOORS,
  },
  high: {
    id: 'high',
    label: 'High',
    subtitle: 'Coin-flip ascent · 1 safe of 2',
    tilesPerRow: 2,
    minesPerRow: 1,
    totalFloors: TOTAL_FLOORS,
  },
  extreme: {
    id: 'extreme',
    label: 'Extreme',
    subtitle: 'Volatile jackpot chase · 1 safe of 3',
    tilesPerRow: 3,
    minesPerRow: 2,
    totalFloors: TOTAL_FLOORS,
  },
};

export function getFloorMultiplier(risk: RiskLevel, floorNumber: number): number {
  if (floorNumber <= 0) return 1;
  const cfg = RISK_CONFIGS[risk];
  const safeTiles = cfg.tilesPerRow - cfg.minesPerRow;
  const singleStepMultiplier = cfg.tilesPerRow / safeTiles;
  const raw = (1 - HOUSE_EDGE) * Math.pow(singleStepMultiplier, floorNumber);
  return Math.floor(raw * 100) / 100;
}

export function getMultiplierTable(risk: RiskLevel): number[] {
  const cfg = RISK_CONFIGS[risk];
  const table: number[] = [];
  for (let floor = 1; floor <= cfg.totalFloors; floor++) {
    table.push(getFloorMultiplier(risk, floor));
  }
  return table;
}

export function formatMultiplier(mult: number): string {
  if (mult >= 1000) return `${Math.round(mult).toLocaleString()}×`;
  if (mult >= 100) return `${mult.toFixed(1)}×`;
  return `${mult.toFixed(2)}×`;
}

export function formatCurrency(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function generateRandomHex(bytesLength = 32): string {
  const arr = new Uint8Array(bytesLength);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

export async function hmacSha256Bytes(key: string, message: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const bytes = await hmacSha256Bytes(key, message);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Derives deterministic mine positions for a single floor using HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}:${floorIndex}`).
 * Uses Fisher-Yates shuffle over [0 .. tilesPerRow - 1] seeded by successive 4-byte slices of the HMAC digest.
 */
export async function deriveFloorMines(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  floorIndex: number,
  risk: RiskLevel
): Promise<number[]> {
  const cfg = RISK_CONFIGS[risk];
  const digest = await hmacSha256Bytes(
    serverSeed,
    `${clientSeed}:${nonce}:tower:${risk}:${floorIndex}`
  );

  const pool: number[] = [];
  for (let i = 0; i < cfg.tilesPerRow; i++) {
    pool.push(i);
  }

  // Fisher-Yates shuffle using 32-bit unsigned slices from digest
  for (let i = pool.length - 1; i > 0; i--) {
    const offset = ((pool.length - 1 - i) * 4) % (digest.length - 3);
    const val =
      ((digest[offset] << 24) |
        (digest[offset + 1] << 16) |
        (digest[offset + 2] << 8) |
        digest[offset + 3]) >>>
      0;
    const j = val % (i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, cfg.minesPerRow).sort((a, b) => a - b);
}

export async function generateFullBoardMines(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  risk: RiskLevel
): Promise<number[][]> {
  const cfg = RISK_CONFIGS[risk];
  const floorPromises: Promise<number[]>[] = [];
  for (let floor = 0; floor < cfg.totalFloors; floor++) {
    floorPromises.push(deriveFloorMines(serverSeed, clientSeed, nonce, floor, risk));
  }
  return Promise.all(floorPromises);
}

export function isTileMine(mineMap: number[][], floorIndex: number, tileIndex: number): boolean {
  const rowMines = mineMap[floorIndex];
  if (!rowMines) return false;
  return rowMines.includes(tileIndex);
}

export function computeNextAutoBetAmount(
  baseBet: number,
  currentBet: number,
  lastWon: boolean,
  config: AutoBetConfig,
  maxBalance: number
): number {
  let next = currentBet;
  if (lastWon) {
    if (config.onWinMode === 'reset') {
      next = baseBet;
    } else {
      next = currentBet * (1 + Math.max(0, config.onWinPercent) / 100);
    }
  } else {
    if (config.onLossMode === 'reset') {
      next = baseBet;
    } else {
      next = currentBet * (1 + Math.max(0, config.onLossPercent) / 100);
    }
  }
  const rounded = Math.max(0.01, Math.round(next * 100) / 100);
  return Math.min(rounded, Math.max(0.01, Math.floor(maxBalance * 100) / 100));
}

export function shouldStopAutoBet(
  sessionAutoProfit: number,
  roundsCompleted: number,
  config: AutoBetConfig,
  nextBet: number,
  balance: number
): { stop: boolean; reason?: string } {
  if (config.totalRounds > 0 && roundsCompleted >= config.totalRounds) {
    return { stop: true, reason: 'Completed target rounds' };
  }
  if (config.stopOnProfit > 0 && sessionAutoProfit >= config.stopOnProfit) {
    return { stop: true, reason: 'Stop on profit limit reached' };
  }
  if (config.stopOnLoss > 0 && sessionAutoProfit <= -config.stopOnLoss) {
    return { stop: true, reason: 'Stop on loss limit reached' };
  }
  if (balance < nextBet || balance < 0.01) {
    return { stop: true, reason: 'Insufficient balance' };
  }
  return { stop: false };
}

export function pickAutoTileForFloor(
  floorIndex: number,
  risk: RiskLevel,
  config: AutoBetConfig
): number {
  const cols = RISK_CONFIGS[risk].tilesPerRow;
  if (config.tileStrategy === 'fixed') {
    return Math.min(config.fixedCol, cols - 1);
  }
  if (config.tileStrategy === 'pattern') {
    const col = config.patternCols[floorIndex] ?? 0;
    return Math.min(col, cols - 1);
  }
  return Math.floor(Math.random() * cols);
}
