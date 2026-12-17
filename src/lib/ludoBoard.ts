import type { LudoColor } from '../types';

export interface BoardCellCoord {
  row: number;
  col: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export const LUDO_SEAT_COLORS: readonly LudoColor[] = ['red', 'green', 'yellow', 'blue'] as const;

export const LUDO_START_OFFSETS: Record<number, number> = {
  0: 0,
  1: 13,
  2: 26,
  3: 39,
};

// Standard 52-cell clockwise outer loop on a 15x15 Ludo board (0-indexed row, col)
export const LUDO_OUTER_TRACK: readonly BoardCellCoord[] = [
  { row: 6, col: 1 }, // 0: Red Start (safe)
  { row: 6, col: 2 }, // 1
  { row: 6, col: 3 }, // 2
  { row: 6, col: 4 }, // 3
  { row: 6, col: 5 }, // 4
  { row: 5, col: 6 }, // 5
  { row: 4, col: 6 }, // 6
  { row: 3, col: 6 }, // 7
  { row: 2, col: 6 }, // 8: Star Safe
  { row: 1, col: 6 }, // 9
  { row: 0, col: 6 }, // 10
  { row: 0, col: 7 }, // 11: Green entry turn
  { row: 0, col: 8 }, // 12
  { row: 1, col: 8 }, // 13: Green Start (safe)
  { row: 2, col: 8 }, // 14
  { row: 3, col: 8 }, // 15
  { row: 4, col: 8 }, // 16
  { row: 5, col: 8 }, // 17
  { row: 6, col: 9 }, // 18
  { row: 6, col: 10 }, // 19
  { row: 6, col: 11 }, // 20
  { row: 6, col: 12 }, // 21: Star Safe
  { row: 6, col: 13 }, // 22
  { row: 6, col: 14 }, // 23
  { row: 7, col: 14 }, // 24: Yellow entry turn
  { row: 8, col: 14 }, // 25
  { row: 8, col: 13 }, // 26: Yellow Start (safe)
  { row: 8, col: 12 }, // 27
  { row: 8, col: 11 }, // 28
  { row: 8, col: 10 }, // 29
  { row: 8, col: 9 }, // 30
  { row: 9, col: 8 }, // 31
  { row: 10, col: 8 }, // 32
  { row: 11, col: 8 }, // 33
  { row: 12, col: 8 }, // 34: Star Safe
  { row: 13, col: 8 }, // 35
  { row: 14, col: 8 }, // 36
  { row: 14, col: 7 }, // 37: Blue entry turn
  { row: 14, col: 6 }, // 38
  { row: 13, col: 6 }, // 39: Blue Start (safe)
  { row: 12, col: 6 }, // 40
  { row: 11, col: 6 }, // 41
  { row: 10, col: 6 }, // 42
  { row: 9, col: 6 }, // 43
  { row: 8, col: 5 }, // 44
  { row: 8, col: 4 }, // 45
  { row: 8, col: 3 }, // 46
  { row: 8, col: 2 }, // 47: Star Safe
  { row: 8, col: 1 }, // 48
  { row: 8, col: 0 }, // 49
  { row: 7, col: 0 }, // 50: Red entry turn
  { row: 6, col: 0 }, // 51
] as const;

// Global track indices that cannot be captured (4 color start gates + 4 star squares)
export const LUDO_SAFE_GLOBAL_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_STAR_GLOBAL_INDICES = new Set<number>([8, 21, 34, 47]);

export const LUDO_HOME_STRETCH: Record<number, readonly BoardCellCoord[]> = {
  // Progress 51..55
  0: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  1: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  2: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  3: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

// Base yard token centers (in 0..15 board coordinate space)
export const LUDO_YARD_SLOTS: Record<number, readonly Point2D[]> = {
  0: [
    { x: 2.0, y: 2.0 },
    { x: 4.0, y: 2.0 },
    { x: 2.0, y: 4.0 },
    { x: 4.0, y: 4.0 },
  ],
  1: [
    { x: 11.0, y: 2.0 },
    { x: 13.0, y: 2.0 },
    { x: 11.0, y: 4.0 },
    { x: 13.0, y: 4.0 },
  ],
  2: [
    { x: 11.0, y: 11.0 },
    { x: 13.0, y: 11.0 },
    { x: 11.0, y: 13.0 },
    { x: 13.0, y: 13.0 },
  ],
  3: [
    { x: 2.0, y: 11.0 },
    { x: 4.0, y: 11.0 },
    { x: 2.0, y: 13.0 },
    { x: 4.0, y: 13.0 },
  ],
};

// Center finish triangle centroids per seat
export const LUDO_HOME_FINISH_POINT: Record<number, Point2D> = {
  0: { x: 6.65, y: 7.5 },
  1: { x: 7.5, y: 6.65 },
  2: { x: 8.35, y: 7.5 },
  3: { x: 7.5, y: 8.35 },
};

export function getSeatIndicesForPlayerCount(playerCount: 2 | 3 | 4): number[] {
  if (playerCount === 2) return [0, 2]; // Opposite diagonal corners
  if (playerCount === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

export function getGlobalTrackIndex(seatIndex: number, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const offset = LUDO_START_OFFSETS[seatIndex] ?? 0;
  return (offset + progress) % 52;
}

export function getTokenBoardPoint(
  seatIndex: number,
  tokenId: number,
  progress: number
): Point2D {
  if (progress < 0) {
    const slots = LUDO_YARD_SLOTS[seatIndex] || LUDO_YARD_SLOTS[0];
    return slots[tokenId % 4];
  }
  if (progress <= 50) {
    const globalIdx = getGlobalTrackIndex(seatIndex, progress) ?? 0;
    const cell = LUDO_OUTER_TRACK[globalIdx];
    return { x: cell.col + 0.5, y: cell.row + 0.5 };
  }
  if (progress <= 55) {
    const lane = LUDO_HOME_STRETCH[seatIndex] || LUDO_HOME_STRETCH[0];
    const cell = lane[progress - 51];
    return { x: cell.col + 0.5, y: cell.row + 0.5 };
  }
  return LUDO_HOME_FINISH_POINT[seatIndex] || { x: 7.5, y: 7.5 };
}

export function isLegalTokenMove(progress: number, diceValue: number): boolean {
  if (diceValue < 1 || diceValue > 6) return false;
  if (progress >= 56) return false;
  if (progress === -1) return diceValue === 6;
  return progress + diceValue <= 56;
}

export function getNextProgress(progress: number, diceValue: number): number {
  if (progress === -1 && diceValue === 6) return 0;
  return progress + diceValue;
}
