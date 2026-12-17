import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resetLocalDbCacheForTests } from '../src/db/localStore.ts';
import { ensureDbLoaded, store } from './store.ts';
import {
  joinRainAsRandomBotForAdmin,
  startRainRound,
  startWagerRainRound,
} from './rainEngine.ts';
import type { BotUserRecord } from './types.ts';

function makeBot(id: string, username: string, rainEnabled = true): BotUserRecord {
  return {
    id,
    username,
    avatarUrl: '',
    chatEnabled: true,
    rainEnabled,
    rainAmountUsd: 0.25,
    customPhrases: [],
    createdAt: Date.now(),
  };
}

test('joinRainAsRandomBotForAdmin joins unique random bots repeatedly on Balance & Wager Rain', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hourdrop-rain-test-'));
  const prevCwd = process.cwd();
  process.chdir(tmpDir);
  resetLocalDbCacheForTests();

  try {
    await ensureDbLoaded();

    // Seed an isolated set of 3 existing bots (2 rainEnabled, 1 fallback)
    store.bots = {
      bot_1: makeBot('bot_1', 'AlphaBot', true),
      bot_2: makeBot('bot_2', 'BetaBot', true),
      bot_3: makeBot('bot_3', 'GammaBot', false),
    };

    const balanceRound = startRainRound(true, 10);
    assert.equal(balanceRound.participants.length, 0);

    const b1 = joinRainAsRandomBotForAdmin('balance');
    assert.equal(b1.participantsCount, 1);
    assert.ok(['bot_1', 'bot_2'].includes(b1.bot.id));

    const b2 = joinRainAsRandomBotForAdmin('balance');
    assert.equal(b2.participantsCount, 2);
    assert.notEqual(b2.bot.id, b1.bot.id);
    assert.ok(['bot_1', 'bot_2'].includes(b2.bot.id));

    // Third click falls back to the remaining unjoined bot_3
    const b3 = joinRainAsRandomBotForAdmin('balance');
    assert.equal(b3.participantsCount, 3);
    assert.equal(b3.bot.id, 'bot_3');
    assert.equal(store.currentRainRound?.participants.length, 3);

    // Fourth click rejects cleanly because all existing bots already joined
    assert.throws(
      () => joinRainAsRandomBotForAdmin('balance'),
      /All existing bots have already joined this round/
    );

    // Wager rain repeated bot joins update equal share denominator each click
    const wagerRound = startWagerRainRound(true, 10);
    assert.equal(wagerRound.participants.length, 0);

    const w1 = joinRainAsRandomBotForAdmin('wager');
    const w2 = joinRainAsRandomBotForAdmin('wager');
    const w3 = joinRainAsRandomBotForAdmin('wager');

    assert.equal(w1.participantsCount, 1);
    assert.equal(w2.participantsCount, 2);
    assert.equal(w3.participantsCount, 3);
    assert.equal(
      new Set([w1.bot.id, w2.bot.id, w3.bot.id]).size,
      3,
      'each click should add a distinct random existing bot'
    );
    assert.ok(w3.estimatedUsd < w1.estimatedUsd, 'equal share should scale with join count');
    assert.equal(
      store.chatMessages.some(
        (message) =>
          message.type === 'rainbot_claim' &&
          typeof message.meta?.roundId === 'string' &&
          typeof message.meta?.userId === 'string'
      ),
      false,
      'Rainbot should not announce individual joiners in chat'
    );

    assert.throws(
      () => joinRainAsRandomBotForAdmin('wager'),
      /All existing bots have already joined this round/
    );

    // Empty bot pool message
    store.bots = {};
    assert.throws(
      () => joinRainAsRandomBotForAdmin('balance'),
      /No existing bot users available/
    );
  } finally {
    process.chdir(prevCwd);
    resetLocalDbCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
