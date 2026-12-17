export type ChronoDropRisk = 'steady' | 'balanced' | 'surge';
export type ChronoDropRows = 8 | 12 | 16;

export const CHRONO_RISKS: ChronoDropRisk[] = ['steady', 'balanced', 'surge'];
export const CHRONO_ROW_COUNTS: ChronoDropRows[] = [8, 12, 16];

/**
 * Calibrated ~98% RTP base tables (2% reference house edge).
 * Inclusive of the 2x Golden Hourglass Prism node on Math.floor(rows / 2).
 * Scales dynamically by (100 - houseEdge) / 98 when Admin configures houseEdge.
 */
export const CHRONO_BASE_MULTIPLIERS: Record<ChronoDropRisk, Record<ChronoDropRows, number[]>> = {
  steady: {
    8: [5.0, 1.9, 1.0, 0.7, 0.45, 0.7, 1.0, 1.9, 5.0],
    12: [9.5, 3.2, 1.7, 1.2, 0.95, 0.75, 0.55, 0.75, 0.95, 1.2, 1.7, 3.2, 9.5],
    16: [16.0, 8.5, 3.4, 2.0, 1.4, 1.1, 0.95, 0.75, 0.6, 0.75, 0.95, 1.1, 1.4, 2.0, 3.4, 8.5, 16.0],
  },
  balanced: {
    8: [10.5, 2.5, 1.1, 0.55, 0.3, 0.55, 1.1, 2.5, 10.5],
    12: [28.0, 9.0, 3.6, 1.7, 0.95, 0.55, 0.25, 0.55, 0.95, 1.7, 3.6, 9.0, 28.0],
    16: [95.0, 36.0, 10.0, 4.4, 2.4, 1.4, 0.85, 0.5, 0.25, 0.5, 0.85, 1.4, 2.4, 4.4, 10.0, 36.0, 95.0],
  },
  surge: {
    8: [23.0, 3.3, 1.05, 0.35, 0.15, 0.35, 1.05, 3.3, 23.0],
    12: [130.0, 19.0, 6.2, 1.75, 0.65, 0.25, 0.15, 0.25, 0.65, 1.75, 6.2, 19.0, 130.0],
    16: [750.0, 105.0, 21.0, 7.0, 3.0, 1.35, 0.6, 0.25, 0.15, 0.25, 0.6, 1.35, 3.0, 7.0, 21.0, 105.0, 750.0],
  },
};

export function getChronoMultipliers(
  risk: ChronoDropRisk,
  rows: ChronoDropRows,
  houseEdge = 1
): number[] {
  const cleanEdge = Math.min(25, Math.max(0.1, Number(houseEdge) || 1));
  const scale = (100 - cleanEdge) / 98;
  return CHRONO_BASE_MULTIPLIERS[risk][rows].map((m) =>
    Math.max(0.05, Math.round(m * scale * 100) / 100)
  );
}

export function getMaxChronoMultiplier(
  risk: ChronoDropRisk,
  rows: ChronoDropRows,
  houseEdge = 1
): number {
  const list = getChronoMultipliers(risk, rows, houseEdge);
  return Math.round(list[0] * 2 * 100) / 100;
}

export function getGoldenChancePercent(rows: ChronoDropRows): number {
  const midRow = Math.floor(rows / 2);
  return Math.round((100 / (midRow + 1)) * 10) / 10;
}

export function formatChronoMultiplier(val: number): string {
  if (val >= 100) return `${Math.round(val)}x`;
  if (val >= 10) return `${val.toFixed(1).replace(/\.0$/, '')}x`;
  return `${val.toFixed(2).replace(/0$/, '').replace(/\.$/, '')}x`;
}

export function getChronoSlotColor(multiplier: number, isGoldenHit = false): {
  bg: string;
  border: string;
  text: string;
  glow: string;
} {
  if (isGoldenHit || multiplier >= 20) {
    return {
      bg: '#F5B81D',
      border: '#FDE047',
      text: '#0D0D10',
      glow: 'rgba(245, 184, 29, 0.55)',
    };
  }
  if (multiplier >= 4) {
    return {
      bg: '#E85D1A',
      border: '#FB923C',
      text: '#FFFFFF',
      glow: 'rgba(232, 93, 26, 0.45)',
    };
  }
  if (multiplier >= 1.2) {
    return {
      bg: '#D92B2B',
      border: '#F87171',
      text: '#FFFFFF',
      glow: 'rgba(217, 43, 43, 0.4)',
    };
  }
  if (multiplier >= 0.7) {
    return {
      bg: '#262630',
      border: '#3F3F4E',
      text: '#E4E4E7',
      glow: 'rgba(161, 161, 170, 0.2)',
    };
  }
  return {
    bg: '#18181E',
    border: '#2B2B36',
    text: '#A1A1AA',
    glow: 'rgba(113, 113, 122, 0.15)',
  };
}
