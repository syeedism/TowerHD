import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AURELIA_FLOORS,
  AURELIA_RISK_CONFIGS,
  computeNextAutoBetAmount,
  getAureliaFloorMultiplier,
  getAureliaMultiplierTable,
  pickAutoTileForFloor,
  shouldStopAutoBet,
} from './aureliaLogic';

test('getAureliaFloorMultiplier matches server formula with 1% house edge', () => {
  assert.equal(getAureliaFloorMultiplier('low', 0, 1), 1);
  // low: 4 cols / 3 safe => Math.floor(0.99 * (4/3) * 100) / 100 = 1.31
  assert.equal(getAureliaFloorMultiplier('low', 1, 1), 1.31);
  // medium: 3 cols / 2 safe => 0.99 * (3/2)^1 = 1.485 -> 1.48
  assert.equal(getAureliaFloorMultiplier('medium', 1, 1), 1.48);
  // high: 2 cols / 1 safe => 0.99 * 2^9 = 506.88
  assert.equal(getAureliaFloorMultiplier('high', 9, 1), 506.88);
  // extreme: 3 cols / 1 safe => 0.99 * 3^3 = 26.73
  assert.equal(getAureliaFloorMultiplier('extreme', 3, 1), 26.73);
});

test('getAureliaMultiplierTable returns 9 strictly increasing multipliers', () => {
  for (const risk of Object.keys(AURELIA_RISK_CONFIGS) as Array<keyof typeof AURELIA_RISK_CONFIGS>) {
    const table = getAureliaMultiplierTable(risk, 1);
    assert.equal(table.length, AURELIA_FLOORS);
    for (let i = 1; i < table.length; i++) {
      assert.ok(table[i].multiplier > table[i - 1].multiplier);
    }
  }
});

test('computeNextAutoBetAmount handles reset and percentage progression', () => {
  assert.equal(
    computeNextAutoBetAmount(
      10,
      20,
      true,
      { onWinMode: 'reset', onWinIncreasePct: 50, onLossMode: 'increase', onLossIncreasePct: 100 },
      500
    ),
    10
  );
  assert.equal(
    computeNextAutoBetAmount(
      10,
      20,
      false,
      { onWinMode: 'reset', onWinIncreasePct: 50, onLossMode: 'increase', onLossIncreasePct: 100 },
      500
    ),
    40
  );
  assert.equal(
    computeNextAutoBetAmount(
      5,
      5,
      true,
      { onWinMode: 'increase', onWinIncreasePct: 25, onLossMode: 'reset', onLossIncreasePct: 0 },
      500
    ),
    6.25
  );
});

test('shouldStopAutoBet enforces round limit, profit/loss caps, and wallet balance', () => {
  assert.equal(
    shouldStopAutoBet({ roundsLimit: 10, stopOnProfit: 0, stopOnLoss: 0 }, { roundsPlayed: 10, sessionProfit: 0 }, 5, 100).stop,
    true
  );
  assert.equal(
    shouldStopAutoBet({ roundsLimit: 0, stopOnProfit: 50, stopOnLoss: 0 }, { roundsPlayed: 3, sessionProfit: 50 }, 5, 100).stop,
    true
  );
  assert.equal(
    shouldStopAutoBet({ roundsLimit: 0, stopOnProfit: 0, stopOnLoss: 25 }, { roundsPlayed: 4, sessionProfit: -25.1 }, 5, 100).stop,
    true
  );
  assert.equal(
    shouldStopAutoBet({ roundsLimit: 0, stopOnProfit: 0, stopOnLoss: 0 }, { roundsPlayed: 1, sessionProfit: 0 }, 15, 10).stop,
    true
  );
  assert.equal(
    shouldStopAutoBet({ roundsLimit: 10, stopOnProfit: 50, stopOnLoss: 25 }, { roundsPlayed: 2, sessionProfit: 10 }, 5, 100).stop,
    false
  );
});

test('pickAutoTileForFloor returns valid column indices across strategies', () => {
  assert.equal(pickAutoTileForFloor('low', 0, 'fixed', 3), 3);
  assert.equal(pickAutoTileForFloor('high', 0, 'fixed', 9), 1);
  assert.equal(pickAutoTileForFloor('medium', 4, 'zigzag', 0), 1);
  const randCol = pickAutoTileForFloor('extreme', 2, 'random', 0, () => 0.99);
  assert.equal(randCol, 2);
});
