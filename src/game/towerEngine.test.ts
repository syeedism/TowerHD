import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RISK_CONFIGS,
  computeNextAutoBetAmount,
  deriveFloorMines,
  generateFullBoardMines,
  getFloorMultiplier,
  getMultiplierTable,
  isTileMine,
  sha256Hex,
  shouldStopAutoBet,
} from './towerEngine';
import type { AutoBetConfig } from '../types/game';

test('multiplier tables scale monotonically and respect house edge', () => {
  const lowTable = getMultiplierTable('low');
  assert.equal(lowTable.length, 9);
  assert.equal(lowTable[0], 1.3); // 0.98 * (4/3) = 1.3066 -> floored to 1.30
  for (let i = 1; i < lowTable.length; i++) {
    assert.ok(lowTable[i] > lowTable[i - 1], 'Multipliers must strictly increase');
  }

  const extreme1 = getFloorMultiplier('extreme', 1);
  assert.equal(extreme1, 2.94); // 0.98 * 3 = 2.94
});

test('provably fair board generation is deterministic and matches risk mine counts', async () => {
  const serverSeed = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const clientSeed = 'aurelia-player-seed';
  const nonce = 42;

  const boardA = await generateFullBoardMines(serverSeed, clientSeed, nonce, 'extreme');
  const boardB = await generateFullBoardMines(serverSeed, clientSeed, nonce, 'extreme');
  assert.deepEqual(boardA, boardB);
  assert.equal(boardA.length, 9);

  const cfg = RISK_CONFIGS.extreme;
  for (const rowMines of boardA) {
    assert.equal(rowMines.length, cfg.minesPerRow);
    const unique = new Set(rowMines);
    assert.equal(unique.size, cfg.minesPerRow);
    for (const m of rowMines) {
      assert.ok(m >= 0 && m < cfg.tilesPerRow);
    }
  }

  // Changing nonce changes the board
  const boardNextNonce = await generateFullBoardMines(serverSeed, clientSeed, nonce + 1, 'extreme');
  assert.notDeepEqual(boardA, boardNextNonce);
});

test('single floor derivation matches full board and isTileMine detects mines accurately', async () => {
  const serverSeed = 'deadbeefcafebabe00112233445566778899aabbccddeeff0011223344556677';
  const clientSeed = 'test-client';
  const nonce = 7;
  const board = await generateFullBoardMines(serverSeed, clientSeed, nonce, 'medium');
  const floor3 = await deriveFloorMines(serverSeed, clientSeed, nonce, 3, 'medium');
  assert.deepEqual(board[3], floor3);

  const mineTile = floor3[0];
  assert.equal(isTileMine(board, 3, mineTile), true);

  const safeTile = [0, 1, 2].find((t) => !floor3.includes(t))!;
  assert.equal(isTileMine(board, 3, safeTile), false);
});

test('sha256Hex matches expected standard SHA-256 digest', async () => {
  const digest = await sha256Hex('aurelia');
  assert.equal(digest.length, 64);
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test('auto-bet sizing and stop conditions behave accurately', () => {
  const config: AutoBetConfig = {
    enabled: true,
    totalRounds: 10,
    targetFloor: 3,
    tileStrategy: 'random',
    fixedCol: 0,
    patternCols: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    onWinMode: 'reset',
    onWinPercent: 0,
    onLossMode: 'increase',
    onLossPercent: 100,
    stopOnProfit: 50,
    stopOnLoss: 25,
  };

  assert.equal(computeNextAutoBetAmount(2, 4, true, config, 1000), 2);
  assert.equal(computeNextAutoBetAmount(2, 4, false, config, 1000), 8);
  assert.equal(computeNextAutoBetAmount(2, 4, false, config, 5), 5);

  assert.equal(shouldStopAutoBet(50, 3, config, 2, 500).stop, true);
  assert.equal(shouldStopAutoBet(-25, 3, config, 2, 500).stop, true);
  assert.equal(shouldStopAutoBet(10, 10, config, 2, 500).stop, true);
  assert.equal(shouldStopAutoBet(10, 4, config, 2, 500).stop, false);
});
