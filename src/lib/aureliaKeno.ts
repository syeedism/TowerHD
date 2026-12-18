// Shared Aurelia Keno math (used by the server engine and the client UI).
// Pure functions only - no DOM, no Node APIs.

export type AureliaBoardSize = 20 | 30 | 40 | 50 | 60 | 70 | 90;
export type AureliaRisk = 'low' | 'medium' | 'high' | 'extreme';

export interface AureliaBoardSpec {
  size: AureliaBoardSize;
  cols: number;
  rows: number;
  drawCount: number;
  maxPicks: number;
}

export const AURELIA_BOARD_SIZES: AureliaBoardSize[] = [20, 30, 40, 50, 60, 70, 90];
export const AURELIA_RISKS: AureliaRisk[] = ['low', 'medium', 'high', 'extreme'];

export const AURELIA_BOARD_SPECS: Record<AureliaBoardSize, AureliaBoardSpec> = {
  20: { size: 20, cols: 5, rows: 4, drawCount: 5, maxPicks: 8 },
  30: { size: 30, cols: 6, rows: 5, drawCount: 8, maxPicks: 10 },
  40: { size: 40, cols: 8, rows: 5, drawCount: 10, maxPicks: 10 },
  50: { size: 50, cols: 10, rows: 5, drawCount: 12, maxPicks: 10 },
  60: { size: 60, cols: 10, rows: 6, drawCount: 15, maxPicks: 10 },
  70: { size: 70, cols: 10, rows: 7, drawCount: 18, maxPicks: 10 },
  90: { size: 90, cols: 10, rows: 9, drawCount: 20, maxPicks: 10 },
};

/** RTP the base payout curves are calibrated to (1.5% edge). */
export const AURELIA_BASE_RTP = 0.985;

export function isAureliaBoardSize(n: unknown): n is AureliaBoardSize {
  return AURELIA_BOARD_SIZES.includes(n as AureliaBoardSize);
}

export function isAureliaRisk(r: unknown): r is AureliaRisk {
  return AURELIA_RISKS.includes(r as AureliaRisk);
}

const LOG_FACT: number[] = [0];
for (let i = 1; i <= 100; i++) LOG_FACT[i] = LOG_FACT[i - 1] + Math.log(i);

function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  return LOG_FACT[n] - LOG_FACT[k] - LOG_FACT[n - k];
}

export function hypergeometricProb(
  boardSize: number,
  drawCount: number,
  picks: number,
  hits: number
): number {
  if (hits < 0 || hits > picks || hits > drawCount) return 0;
  if (drawCount - hits > boardSize - picks) return 0;
  return Math.exp(
    logChoose(picks, hits) + logChoose(boardSize - picks, drawCount - hits) - logChoose(boardSize, drawCount)
  );
}

export function getHitProbabilities(boardSize: AureliaBoardSize, picks: number): number[] {
  const { drawCount } = AURELIA_BOARD_SPECS[boardSize];
  const probs: number[] = [];
  for (let h = 0; h <= picks; h++) probs.push(hypergeometricProb(boardSize, drawCount, picks, h));
  return probs;
}

function roundMultiplier(val: number): number {
  if (val <= 0) return 0;
  if (val < 10) return Math.round(val * 100) / 100;
  if (val < 100) return Math.round(val * 10) / 10;
  return Math.round(val);
}

const BASE_CACHE = new Map<string, number[]>();

/** Base payout multipliers (hits 0..picks), calibrated to ~98.5% RTP. */
export function getBasePayoutMultipliers(
  boardSize: AureliaBoardSize,
  risk: AureliaRisk,
  picks: number
): number[] {
  if (picks <= 0) return [];
  const key = `${boardSize}:${risk}:${picks}`;
  const cached = BASE_CACHE.get(key);
  if (cached) return cached;

  const probs = getHitProbabilities(boardSize, picks);
  const { drawCount } = AURELIA_BOARD_SPECS[boardSize];
  const maxPossibleHit = Math.min(picks, drawCount);
  const targetRtp = AURELIA_BASE_RTP;
  const expectedHits = (picks * drawCount) / boardSize;

  let minPayingHit: number;
  let exponent: number;
  let zeroHitWeight = 0;

  if (risk === 'low') {
    minPayingHit = Math.max(1, Math.floor(expectedHits * 0.5));
    exponent = 1.15;
    if (picks >= 5) zeroHitWeight = 0.08;
  } else if (risk === 'medium') {
    minPayingHit = Math.max(1, Math.ceil(expectedHits * 0.72));
    exponent = 1.75;
  } else if (risk === 'high') {
    minPayingHit = Math.max(1, Math.ceil(expectedHits * 1.05));
    exponent = 2.45;
  } else {
    minPayingHit = Math.max(1, Math.ceil(expectedHits * 1.45));
    exponent = 3.25;
  }
  if (minPayingHit > maxPossibleHit) minPayingHit = maxPossibleHit;

  if (picks === 1) {
    const p1 = probs[1];
    const p0 = probs[0];
    let result: number[];
    if (risk === 'low') {
      result = [0.4, roundMultiplier((targetRtp - p0 * 0.4) / p1)];
    } else if (risk === 'medium') {
      result = [0.2, roundMultiplier((targetRtp - p0 * 0.2) / p1)];
    } else {
      result = [0, roundMultiplier(targetRtp / p1)];
    }
    BASE_CACHE.set(key, result);
    return result;
  }

  const raw = new Array<number>(picks + 1).fill(0);
  for (let h = minPayingHit; h <= maxPossibleHit; h++) {
    const p = probs[h];
    if (p <= 0) continue;
    const progress =
      maxPossibleHit === minPayingHit ? 1 : (h - minPayingHit) / (maxPossibleHit - minPayingHit);
    const invFactor = Math.pow(1 / Math.max(p, 1e-9), 0.36 + (exponent - 1) * 0.14);
    const rampFactor = Math.pow(1 + progress * 3.5, exponent);
    raw[h] = invFactor * rampFactor;
  }

  let rawEv = 0;
  for (let h = minPayingHit; h <= maxPossibleHit; h++) rawEv += probs[h] * raw[h];
  const scale = rawEv > 0 ? (targetRtp - zeroHitWeight) / rawEv : 0;

  const mult = new Array<number>(picks + 1).fill(0);
  if (zeroHitWeight > 0 && probs[0] > 0) {
    mult[0] = roundMultiplier(Math.min(0.5, zeroHitWeight / probs[0]));
  }
  const maxCap = risk === 'extreme' ? 25000 : risk === 'high' ? 10000 : risk === 'medium' ? 2500 : 500;
  for (let h = minPayingHit; h <= maxPossibleHit; h++) {
    mult[h] = roundMultiplier(Math.min(maxCap, raw[h] * scale));
  }

  let prev = 0;
  for (let h = minPayingHit; h <= maxPossibleHit; h++) {
    if (mult[h] > 0) {
      if (mult[h] < 0.25) mult[h] = 0.25;
      if (mult[h] <= prev) mult[h] = roundMultiplier(prev + (prev < 2 ? 0.25 : prev < 10 ? 0.5 : 1));
      prev = mult[h];
    }
  }

  let actualEv = 0;
  for (let h = 0; h <= maxPossibleHit; h++) actualEv += probs[h] * mult[h];
  if (actualEv > 0 && Math.abs(actualEv - targetRtp) > 0.015) {
    const fine = targetRtp / actualEv;
    let prevM = 0;
    for (let h = 0; h <= maxPossibleHit; h++) {
      if (mult[h] === 0) continue;
      if (h === 0) {
        mult[0] = roundMultiplier(Math.min(0.5, mult[0] * fine));
        continue;
      }
      let next = roundMultiplier(Math.min(maxCap, mult[h] * fine));
      if (next <= prevM) next = roundMultiplier(prevM + (prevM < 2 ? 0.2 : 0.5));
      mult[h] = next;
      prevM = next;
    }
  }

  BASE_CACHE.set(key, mult);
  return mult;
}

/**
 * Payout table with the platform's configured house edge applied.
 * `houseEdgePct` is the admin-configured edge (default 1.5 => RTP 98.5%, base curve unchanged).
 */
export function getAureliaPayoutTable(
  boardSize: AureliaBoardSize,
  risk: AureliaRisk,
  picks: number,
  houseEdgePct: number
): number[] {
  const base = getBasePayoutMultipliers(boardSize, risk, picks);
  const edge = Math.min(25, Math.max(0.1, Number(houseEdgePct) || 1.5));
  const factor = (100 - edge) / 100 / AURELIA_BASE_RTP;
  return base.map((m) => (m <= 0 ? 0 : Math.max(0.1, Math.round(m * factor * 100) / 100)));
}

export function aureliaDrawSpec(boardSize: AureliaBoardSize) {
  return AURELIA_BOARD_SPECS[boardSize];
}
