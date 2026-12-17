import type { BetRecord } from '../../types';

export interface GameSessionStats {
  startedAt: number;
  rounds: number;
  wins: number;
  losses: number;
  wagered: number;
  payout: number;
  profit: number;
  bestWin: number;
  currentStreak: number;
  bestWinStreak: number;
  recentResults: boolean[];
  lastRoundAt: number | null;
}

export function createEmptyGameSessionStats(): GameSessionStats {
  return {
    startedAt: Date.now(),
    rounds: 0,
    wins: 0,
    losses: 0,
    wagered: 0,
    payout: 0,
    profit: 0,
    bestWin: 0,
    currentStreak: 0,
    bestWinStreak: 0,
    recentResults: [],
    lastRoundAt: null,
  };
}

export function accumulateGameSessionStats(
  previous: GameSessionStats,
  bet: BetRecord
): GameSessionStats {
  const wageredValue = Number(bet.betAmount);
  const payoutValue = Number(bet.payoutAmount);
  const profitValue = Number(bet.profitAmount);

  const wagered = Number.isFinite(wageredValue) ? Math.max(0, wageredValue) : 0;
  const payout = Number.isFinite(payoutValue) ? Math.max(0, payoutValue) : 0;
  const profit = Number.isFinite(profitValue) ? profitValue : payout - wagered;
  const won = Boolean(bet.won) || profit > 0.0000001;

  const nextStreak = won
    ? previous.currentStreak > 0
      ? previous.currentStreak + 1
      : 1
    : previous.currentStreak < 0
      ? previous.currentStreak - 1
      : -1;

  return {
    ...previous,
    rounds: previous.rounds + 1,
    wins: previous.wins + (won ? 1 : 0),
    losses: previous.losses + (won ? 0 : 1),
    wagered: previous.wagered + wagered,
    payout: previous.payout + payout,
    profit: previous.profit + profit,
    bestWin: Math.max(previous.bestWin, payout),
    currentStreak: nextStreak,
    bestWinStreak: Math.max(previous.bestWinStreak, nextStreak > 0 ? nextStreak : 0),
    recentResults: [won, ...previous.recentResults].slice(0, 24),
    lastRoundAt: Date.now(),
  };
}
