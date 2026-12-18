import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resetLocalDbCacheForTests } from '../src/db/localStore.ts';
import {
  clampGuessMultiplier,
  evaluateTargetDropRound,
  rollMultiplierFromFloat,
} from '../src/components/games/targetDrop/targetDropMath.ts';
import { fairFloat } from './cryptoUtils.ts';
import { playCoinFlip, playDice, playLimbo, playTargetDrop } from './gamesEngine.ts';
import { createUserRecord, ensureDbLoaded } from './store.ts';

// Wallet balances are floored to 4 decimals by roundCrypto(), whose 1e-9 epsilon can drop an
// already-4dp amount by one unit (0.0001 USDT) at larger balances. That is existing wallet
// behaviour shared by every game, so balance checks allow exactly one wallet unit.
const WALLET_UNIT = 1.01e-4;

async function withFundedUser(fn: (user: ReturnType<typeof createUserRecord>) => Promise<void>) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hourdrop-originals-test-'));
  const prevCwd = process.cwd();
  process.chdir(tmpDir);
  resetLocalDbCacheForTests();
  try {
    await ensureDbLoaded();
    const user = createUserRecord({
      username: 'orig_tester',
      email: 'orig@example.com',
      authMethod: 'local',
    });
    user.balances.USDT = 5000;
    await fn(user);
  } finally {
    process.chdir(prevCwd);
    resetLocalDbCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('Coin Flip settles server-side, pays RTP x 2^n and can be re-derived from the seeds', async () => {
  await withFundedUser(async (user) => {
    let wins = 0;
    for (let i = 0; i < 120; i++) {
      const coins = (i % 5) + 1;
      const pick = i % 2 === 0 ? 'heads' : 'tails';
      const { serverSeed, clientSeed, nonce } = user.fairness;
      const before = user.balances.USDT;
      const res = await playCoinFlip(user, 'USDT', 1, pick, coins);

      const expected = Array.from({ length: coins }, (_, c) =>
        fairFloat(serverSeed, clientSeed, nonce, c) < 0.5 ? 'heads' : 'tails'
      );
      assert.deepEqual(res.flips, expected);
      assert.equal(res.won, expected.every((s) => s === pick));
      assert.equal(res.bet.nonce, nonce);

      const mult = Math.round(0.99 * 2 ** coins * 100) / 100;
      assert.equal(res.payout, res.won ? Number((1 * mult).toFixed(8)) : 0);
      assert.ok(Math.abs(user.balances.USDT - (before - 1 + res.payout)) < WALLET_UNIT);
      if (res.won) wins++;
    }
    assert.ok(wins > 0, 'expected at least one win across 120 rounds');
  });
});

test('Coin Flip rejects invalid picks and coin counts without charging', async () => {
  await withFundedUser(async (user) => {
    const before = user.balances.USDT;
    // @ts-expect-error deliberately invalid
    await assert.rejects(playCoinFlip(user, 'USDT', 1, 'edge', 1), /heads or tails/);
    await assert.rejects(playCoinFlip(user, 'USDT', 1, 'heads', 6), /1 to 5 coins/);
    await assert.rejects(playCoinFlip(user, 'USDT', 1, 'heads', 0), /1 to 5 coins/);
    await assert.rejects(playCoinFlip(user, 'USDT', 1, 'heads', 1.5), /1 to 5 coins/);
    assert.equal(user.balances.USDT, before);
  });
});

test('Target Drop pays by closeness and matches an independent recomputation', async () => {
  await withFundedUser(async (user) => {
    let hits = 0;
    for (let i = 0; i < 150; i++) {
      const guess = [1.5, 2, 5, 10, 25][i % 5];
      const { serverSeed, clientSeed, nonce } = user.fairness;
      const before = user.balances.USDT;
      const res = await playTargetDrop(user, 'USDT', 1, guess);

      const rolled = rollMultiplierFromFloat(fairFloat(serverSeed, clientSeed, nonce, 0));
      const ev = evaluateTargetDropRound(clampGuessMultiplier(guess), rolled, 0.98);
      assert.equal(res.round.rolledMultiplier, rolled);
      assert.equal(res.round.payoutMultiplier, ev.payoutMultiplier);
      assert.equal(res.round.isHit, ev.isHit);
      assert.ok(Math.abs(user.balances.USDT - (before - 1 + res.payout)) < WALLET_UNIT);
      if (!ev.isHit) assert.equal(res.payout, 0);
      if (ev.isHit) hits++;
    }
    assert.ok(hits > 0, 'expected at least one zone hit across 150 rounds');
  });
});

test('Target Drop rejects out-of-range guesses', async () => {
  await withFundedUser(async (user) => {
    await assert.rejects(playTargetDrop(user, 'USDT', 1, 1.0), /between 1.10x and 100.00x/);
    await assert.rejects(playTargetDrop(user, 'USDT', 1, 250), /between 1.10x and 100.00x/);
    await assert.rejects(playTargetDrop(user, 'USDT', 1, Number.NaN), /between 1.10x and 100.00x/);
  });
});

test('Dice and Limbo keep their server-authoritative behaviour behind the new boards', async () => {
  await withFundedUser(async (user) => {
    const d = await playDice(user, 'USDT', 1, 'over', 50);
    assert.ok(d.roll >= 0 && d.roll <= 99.99);
    assert.equal(d.won, d.roll > 50);
    const l = await playLimbo(user, 'USDT', 1, 2);
    assert.equal(l.won, l.crashMultiplier >= 2);
    assert.equal(l.targetMultiplier, 2);
  });
});
