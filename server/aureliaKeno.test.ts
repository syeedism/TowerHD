import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AURELIA_BOARD_SIZES,
  AURELIA_BOARD_SPECS,
  AURELIA_RISKS,
  getAureliaPayoutTable,
  getHitProbabilities,
} from '../src/lib/aureliaKeno.ts';
import { fairShuffle } from './cryptoUtils.ts';

function rtp(size: (typeof AURELIA_BOARD_SIZES)[number], risk: (typeof AURELIA_RISKS)[number], picks: number, edge: number) {
  const probs = getHitProbabilities(size, picks);
  const table = getAureliaPayoutTable(size, risk, picks, edge);
  return probs.reduce((sum, p, h) => sum + p * (table[h] ?? 0), 0);
}

test('hit probabilities sum to 1 for every board and pick count', () => {
  for (const size of AURELIA_BOARD_SIZES) {
    const { maxPicks } = AURELIA_BOARD_SPECS[size];
    for (let picks = 1; picks <= maxPicks; picks++) {
      const total = getHitProbabilities(size, picks).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(total - 1) < 1e-9, `${size}/${picks} sums to ${total}`);
    }
  }
});

test('payout tables never exceed the configured RTP by more than rounding noise', () => {
  for (const size of AURELIA_BOARD_SIZES) {
    const { maxPicks } = AURELIA_BOARD_SPECS[size];
    for (const risk of AURELIA_RISKS) {
      for (let picks = 1; picks <= maxPicks; picks++) {
        const value = rtp(size, risk, picks, 1.5);
        assert.ok(value <= 1.0, `${size}/${risk}/${picks} RTP ${value.toFixed(4)} above 100%`);
        assert.ok(value > 0.9, `${size}/${risk}/${picks} RTP ${value.toFixed(4)} implausibly low`);
      }
    }
  }
});

test('a larger house edge lowers every paying multiplier', () => {
  const lo = getAureliaPayoutTable(40, 'medium', 5, 1.5);
  const hi = getAureliaPayoutTable(40, 'medium', 5, 5);
  lo.forEach((m, i) => assert.ok(hi[i] <= m));
});

test('draw is deterministic, unique and sized to the board spec', () => {
  for (const size of AURELIA_BOARD_SIZES) {
    const spec = AURELIA_BOARD_SPECS[size];
    const pool = Array.from({ length: size }, (_, i) => i + 1);
    const a = fairShuffle(pool, 'seed', 'client', 7, 'aurelia_keno').slice(0, spec.drawCount);
    const b = fairShuffle(pool, 'seed', 'client', 7, 'aurelia_keno').slice(0, spec.drawCount);
    assert.deepEqual(a, b);
    assert.equal(new Set(a).size, spec.drawCount);
    assert.ok(a.every((n) => n >= 1 && n <= size));
  }
});
