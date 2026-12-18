export const TARGET_DROP_MIN_GUESS = 1.1;
export const TARGET_DROP_MAX_GUESS = 100.0;
export const TARGET_DROP_TOLERANCE = 0.25; // ±25% relative distance window
export const TARGET_DROP_RTP = 0.98; // 98.0% calibrated Return to Player (2% house edge)
export const TARGET_DROP_MAX_ROLL = 1000.0;

export interface TargetDropEvaluation {
  guessMultiplier: number;
  rolledMultiplier: number;
  relativeError: number;
  closenessPct: number; // 0..100 (100 = exact hit)
  isHit: boolean;
  isBullseye: boolean;
  payoutMultiplier: number;
  exactHitMultiplier: number;
  zoneMin: number;
  zoneMax: number;
  winChancePct: number;
}

export function clampGuessMultiplier(val: number): number {
  if (!Number.isFinite(val)) return 2.0;
  const clamped = Math.min(TARGET_DROP_MAX_GUESS, Math.max(TARGET_DROP_MIN_GUESS, val));
  return Math.round(clamped * 100) / 100;
}

export function rawClosenessScore(guess: number, rolled: number): number {
  const relErr = Math.abs(rolled - guess) / guess;
  if (relErr > TARGET_DROP_TOLERANCE) return 0;
  const c = 1 - relErr / TARGET_DROP_TOLERANCE;
  return 0.12 * c + 0.88 * c * c;
}

export function getTargetZoneBounds(guess: number): {
  zoneMin: number;
  zoneMax: number;
  winChancePct: number;
} {
  const g = clampGuessMultiplier(guess);
  const zoneMin = Math.max(1.0, Math.round(g * (1 - TARGET_DROP_TOLERANCE) * 100) / 100);
  const zoneMax = Math.min(
    TARGET_DROP_MAX_ROLL,
    Math.round(g * (1 + TARGET_DROP_TOLERANCE) * 100) / 100
  );
  const rLower = Math.max(1.0, g * (1 - TARGET_DROP_TOLERANCE));
  const rUpper = Math.min(TARGET_DROP_MAX_ROLL, g * (1 + TARGET_DROP_TOLERANCE));
  const chance = rUpper > rLower ? (1 / rLower - 1 / rUpper) * 100 : 0;
  return {
    zoneMin,
    zoneMax,
    winChancePct: Math.round(chance * 100) / 100,
  };
}

/**
 * Computes exact numerical expectation E[rawClosenessScore(G, R)] over u in [0, 1)
 * where R(u) = min(1000, floor((1/(1-u))*100)/100).
 * Keeps calibrated RTP strictly at 98.0% for every guess G in [1.10, 100.00].
 */
export function getScaleFactorForGuess(guess: number, rtp: number = TARGET_DROP_RTP): number {
  const g = clampGuessMultiplier(guess);
  const rLower = Math.max(1.0, g * (1 - TARGET_DROP_TOLERANCE));
  const rUpper = Math.min(TARGET_DROP_MAX_ROLL, g * (1 + TARGET_DROP_TOLERANCE));
  if (rUpper <= rLower) return 1;

  const uMin = 1 - 1 / rLower;
  const uMax = 1 - 1 / rUpper;
  const steps = 1200;
  const du = (uMax - uMin) / steps;
  let expectedRaw = 0;

  for (let i = 0; i < steps; i++) {
    const u = uMin + (i + 0.5) * du;
    const r = Math.min(TARGET_DROP_MAX_ROLL, Math.floor((1 / (1 - u)) * 100) / 100);
    expectedRaw += rawClosenessScore(g, r) * du;
  }

  if (expectedRaw <= 1e-9) return 1;
  return rtp / expectedRaw;
}

export function getExactHitMultiplier(guess: number, rtp: number = TARGET_DROP_RTP): number {
  const g = clampGuessMultiplier(guess);
  const scale = getScaleFactorForGuess(g, rtp);
  return Math.round(scale * rawClosenessScore(g, g) * 100) / 100;
}

export function rollMultiplierFromFloat(u: number): number {
  const safeU = Math.min(0.999999999999, Math.max(0, u));
  const raw = 1 / (1 - safeU);
  const floored = Math.floor(raw * 100) / 100;
  return Math.min(TARGET_DROP_MAX_ROLL, Math.max(1.0, floored));
}

export function evaluateTargetDropRound(
  guessInput: number,
  rolledMultiplier: number,
  rtp: number = TARGET_DROP_RTP
): TargetDropEvaluation {
  const guess = clampGuessMultiplier(guessInput);
  const relErr = Math.abs(rolledMultiplier - guess) / guess;
  const isHit = relErr <= TARGET_DROP_TOLERANCE;
  const closenessPct = isHit
    ? Math.max(0, Math.min(100, Math.round((1 - relErr / TARGET_DROP_TOLERANCE) * 1000) / 10))
    : 0;
  const isBullseye = relErr <= 0.03;

  const scale = getScaleFactorForGuess(guess, rtp);
  const raw = rawClosenessScore(guess, rolledMultiplier);
  const payoutMultiplier = raw > 0 ? Math.round(scale * raw * 100) / 100 : 0;
  const exactHitMultiplier = Math.round(scale * rawClosenessScore(guess, guess) * 100) / 100;
  const { zoneMin, zoneMax, winChancePct } = getTargetZoneBounds(guess);

  return {
    guessMultiplier: guess,
    rolledMultiplier,
    relativeError: Math.round(relErr * 10000) / 10000,
    closenessPct,
    isHit,
    isBullseye,
    payoutMultiplier,
    exactHitMultiplier,
    zoneMin,
    zoneMax,
    winChancePct,
  };
}

export function buildCurveSamples(guessInput: number, points = 49, rtp: number = TARGET_DROP_RTP): {
  r: number;
  mult: number;
}[] {
  const g = clampGuessMultiplier(guessInput);
  const scale = getScaleFactorForGuess(g, rtp);
  const rStart = Math.max(1.0, g * (1 - TARGET_DROP_TOLERANCE));
  const rEnd = Math.min(TARGET_DROP_MAX_ROLL, g * (1 + TARGET_DROP_TOLERANCE));
  const out: { r: number; mult: number }[] = [];
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const r = rStart + (rEnd - rStart) * t;
    const raw = rawClosenessScore(g, r);
    const mult = Math.round(scale * raw * 100) / 100;
    out.push({ r: Math.round(r * 100) / 100, mult });
  }
  return out;
}
