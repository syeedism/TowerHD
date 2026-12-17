import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resetLocalDbCacheForTests } from '../src/db/localStore.ts';
import {
  getGlobalTrackIndex,
  getSeatIndicesForPlayerCount,
  isLegalTokenMove,
  LUDO_SAFE_GLOBAL_INDICES,
} from '../src/lib/ludoBoard.ts';
import { ensureDbLoaded, store } from './store.ts';
import type { UserRecord } from './types.ts';
import {
  createLudoMatch,
  executeLudoMoveForActor,
  executeLudoRollForActor,
  forfeitLudoMatch,
  joinLudoMatch,
  leaveLudoMatch,
  sanitizeLudoMatchForClient,
} from './ludoEngine.ts';
import { fairFloat } from './cryptoUtils.ts';

function makeTestUser(id: string, username: string, balance = 100): UserRecord {
  const now = Date.now();
  return {
    id,
    username,
    email: `${username}@example.com`,
    authMethod: 'local',
    isAdmin: false,
    suspended: false,
    balances: { USDT: balance },
    rainBalanceUsdt: 10,
    bonusBalanceUsdt: 15,
    depositAddresses: {
      ERC20: '0x1111111111111111111111111111111111111111',
      BEP20: '0x2222222222222222222222222222222222222222',
    },
    totalDepositedUsd: balance,
    hasDeposited: true,
    depositWagerRemainingUsd: 0,
    rainWagerRemainingUsd: 0,
    rainWagerTargetUsd: 0,
    bonusWagerRemainingUsd: 0,
    bonusWagerTargetUsd: 0,
    wagerCompletedUsd: 0,
    wagerLedger: [],
    rainBypassRequirements: false,
    wagerMilestones: [],
    kyc: { status: 'verified' },
    twoFactor: { enabled: false, recoveryCodeHashes: [] },
    fairness: {
      serverSeed: 'test_server_seed_abc',
      serverSeedHash: 'test_hash_abc',
      clientSeed: 'test_client_seed',
      nonce: 0,
      history: [],
    },
    createdAt: now,
    lastActiveAt: now,
  };
}

function findRollNonceForDie(
  serverSeed: string,
  clientSeed: string,
  desiredDie: number
): number {
  for (let i = 0; i < 500; i++) {
    const f = fairFloat(serverSeed, clientSeed, i, 'ludo');
    const die = Math.min(6, Math.max(1, Math.floor(f * 6) + 1));
    if (die === desiredDie) return i;
  }
  throw new Error(`Could not find deterministic roll for die=${desiredDie}`);
}

test('board helpers enforce 2P/3P/4P seats, yard exit on 6, and exact home arrival', () => {
  assert.deepEqual(getSeatIndicesForPlayerCount(2), [0, 2]);
  assert.deepEqual(getSeatIndicesForPlayerCount(3), [0, 1, 2]);
  assert.deepEqual(getSeatIndicesForPlayerCount(4), [0, 1, 2, 3]);

  assert.equal(isLegalTokenMove(-1, 5), false);
  assert.equal(isLegalTokenMove(-1, 6), true);
  assert.equal(isLegalTokenMove(53, 4), false);
  assert.equal(isLegalTokenMove(53, 3), true);
  assert.equal(isLegalTokenMove(56, 1), false);

  // Seat 2 starts at global 26; progress 0 -> global 26 (safe square)
  assert.equal(getGlobalTrackIndex(2, 0), 26);
  assert.equal(LUDO_SAFE_GLOBAL_INDICES.has(26), true);
  assert.equal(LUDO_SAFE_GLOBAL_INDICES.has(8), true);
});

test('PvP Ludo create, join, leave refund, forfeit payout, captures, 3x6 skip, and win settlement', async () => {
  const prevHost = process.env['SQL_HOST'];
  const prevFile = process.env['VALENCE_DB_FILE'];
  delete process.env['SQL_HOST'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ludo-engine-test-'));
  process.env['VALENCE_DB_FILE'] = path.join(dir, 'db.json');
  resetLocalDbCacheForTests();

  try {
    await ensureDbLoaded();

    const p1 = makeTestUser('usr_p1', 'Alice', 50);
    const p2 = makeTestUser('usr_p2', 'Bob', 50);
    store.users[p1.id] = p1;
    store.users[p2.id] = p2;
    store.ludoMatches = [];

    // 1. Create a 2P PvP room & verify waiting room refund on leave
    const waitMatch = await createLudoMatch(p1, {
      mode: 'pvp',
      playerCount: 2,
      stakeUsdt: 5,
      walletType: 'rain', // Should coerce to main for PvP
    });
    assert.equal(waitMatch.walletType, 'main');
    assert.equal(waitMatch.status, 'WAITING');
    assert.equal(p1.balances.USDT, 45);
    assert.equal(sanitizeLudoMatchForClient(waitMatch).serverSeed, undefined);

    await leaveLudoMatch(p1, waitMatch.id);
    assert.equal(p1.balances.USDT, 50);
    assert.equal(waitMatch.status, 'CANCELLED');

    // 2. Create 2P PvP match and have p2 join -> PLAYING
    const pvpMatch = await createLudoMatch(p1, {
      mode: 'pvp',
      playerCount: 2,
      stakeUsdt: 10,
      walletType: 'main',
    });
    assert.equal(p1.balances.USDT, 40);

    await joinLudoMatch(p2, pvpMatch.id);
    assert.equal(p2.balances.USDT, 40);
    assert.equal(pvpMatch.status, 'PLAYING');
    assert.equal(pvpMatch.seats.length, 2);
    assert.equal(pvpMatch.potUsdt, 20);
    const edge = pvpMatch.houseEdgePercent;
    const expectedPayout = Number((20 * ((100 - edge) / 100)).toFixed(6));
    assert.equal(pvpMatch.winnerPayoutUsdt, expectedPayout);

    // 3. Test non-safe capture & safe square immunity deterministically
    // Put seat 0 (red) pawn 0 at progress 1 (global 1), seat 2 (yellow) pawn 0 at global 2 (progress 28)
    pvpMatch.seats[0].tokens[0].progress = 1;
    pvpMatch.seats[1].tokens[0].progress = 28; // Seat 2 offset 26 + 28 = 54 % 52 = 2 (non-safe!)
    pvpMatch.currentTurnSeatIndex = 0;
    pvpMatch.turnPhase = 'ROLL';
    pvpMatch.rollCount = findRollNonceForDie(pvpMatch.serverSeed, pvpMatch.clientSeed, 1);

    await executeLudoRollForActor(p1.id, pvpMatch.id);
    assert.equal(pvpMatch.diceValue, 1);
    assert.equal(pvpMatch.turnPhase, 'MOVE');
    assert.ok(pvpMatch.legalTokenIds.includes(0));

    await executeLudoMoveForActor(p1.id, pvpMatch.id, 0);
    // Opponent pawn should be captured back to yard (-1), and p1 gets bonus turn!
    assert.equal(pvpMatch.seats[0].tokens[0].progress, 2);
    assert.equal(pvpMatch.seats[1].tokens[0].progress, -1);
    assert.equal(pvpMatch.seats[0].capturesCount, 1);
    assert.equal(pvpMatch.currentTurnSeatIndex, 0);
    assert.equal(pvpMatch.turnPhase, 'ROLL');

    // 4. Test three consecutive 6s skips turn
    pvpMatch.consecutiveSixes = 2;
    pvpMatch.rollCount = findRollNonceForDie(pvpMatch.serverSeed, pvpMatch.clientSeed, 6);
    await executeLudoRollForActor(p1.id, pvpMatch.id);
    assert.equal(pvpMatch.currentTurnSeatIndex, 2);
    assert.equal(pvpMatch.turnPhase, 'ROLL');
    assert.equal(pvpMatch.consecutiveSixes, 0);

    // 5. Test exact roll 56 wins the match & settles payout
    pvpMatch.currentTurnSeatIndex = 0;
    pvpMatch.turnPhase = 'ROLL';
    pvpMatch.seats[0].tokens = [
      { id: 0, progress: 56 },
      { id: 1, progress: 56 },
      { id: 2, progress: 56 },
      { id: 3, progress: 54 },
    ];
    pvpMatch.seats[0].finishedCount = 3;
    pvpMatch.rollCount = findRollNonceForDie(pvpMatch.serverSeed, pvpMatch.clientSeed, 2);

    await executeLudoRollForActor(p1.id, pvpMatch.id);
    assert.deepEqual(pvpMatch.legalTokenIds, [3]);
    await executeLudoMoveForActor(p1.id, pvpMatch.id, 3);

    assert.equal(pvpMatch.status, 'FINISHED');
    assert.equal(pvpMatch.winnerUserId, p1.id);
    assert.equal(p1.balances.USDT, Number((40 + expectedPayout).toFixed(6)));
    assert.equal(sanitizeLudoMatchForClient(pvpMatch).serverSeed, pvpMatch.serverSeed);

    // 6. Test 3P Bot Match & Forfeit in 2P PvP
    const botMatch = await createLudoMatch(p1, {
      mode: 'bots',
      playerCount: 3,
      stakeUsdt: 2,
      walletType: 'rain',
    });
    assert.equal(botMatch.status, 'PLAYING');
    assert.equal(botMatch.walletType, 'rain');
    assert.equal(botMatch.seats.length, 3);
    assert.equal(botMatch.seats.filter((s) => s.isBot).length, 2);

    // Forfeit settles remaining opponent/bot
    await forfeitLudoMatch(p1, botMatch.id);
    assert.equal(botMatch.status, 'PLAYING'); // 2 bots still left in 3P!
    const twoPBot = await createLudoMatch(p2, {
      mode: 'bots',
      playerCount: 2,
      stakeUsdt: 1,
      walletType: 'main',
    });
    await forfeitLudoMatch(p2, twoPBot.id);
    assert.equal(twoPBot.status, 'FINISHED');
    assert.equal(twoPBot.seats[1].userId, twoPBot.winnerUserId);
  } finally {
    store.ludoMatches = [];
    resetLocalDbCacheForTests();
    if (prevHost !== undefined) process.env['SQL_HOST'] = prevHost;
    if (prevFile !== undefined) {
      process.env['VALENCE_DB_FILE'] = prevFile;
    } else {
      delete process.env['VALENCE_DB_FILE'];
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
