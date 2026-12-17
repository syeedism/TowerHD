import crypto from 'node:crypto';
import {
  fairFloat,
  generateClientSeed,
  generateServerSeed,
  sha256Hex,
} from './cryptoUtils.ts';
import {
  DEFAULT_GAME_HOUSE_EDGES,
  isDbLoaded,
  pickRandomBotAvatar,
  recordTransaction,
  roundCrypto,
  saveNow,
  store,
} from './store.ts';
import { deleteLudoMatchDb, upsertBetDb, upsertLudoMatchDb, upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import {
  applyWagerProgression,
  broadcastBet,
  broadcastLudoLobbies,
  broadcastLudoMatch,
  notifyUserWalletUpdated,
} from './rainEngine.ts';
import {
  getGlobalTrackIndex,
  getNextProgress,
  getSeatIndicesForPlayerCount,
  isLegalTokenMove,
  LUDO_SAFE_GLOBAL_INDICES,
  LUDO_SEAT_COLORS,
} from '../src/lib/ludoBoard.ts';
import type {
  BetRecord,
  LudoLobbySummary,
  LudoMatch,
  LudoMode,
  LudoMoveEvent,
  LudoSeat,
  UserRecord,
  WalletType,
} from './types.ts';

export const LUDO_TURN_TIMEOUT_MS = 25_000;
const BOT_ROLL_DELAY_MS = 700;
const BOT_MOVE_DELAY_MS = 750;
const MAX_STORED_MATCHES = 80;

const FALLBACK_LUDO_BOTS = [
  { id: 'ludo_bot_atlas', username: 'AtlasGrid', avatarUrl: '/avatars/bot_owl.jpg' },
  { id: 'ludo_bot_nova', username: 'NovaMint', avatarUrl: '/avatars/bot_fox.jpg' },
  { id: 'ludo_bot_cipher', username: 'CipherNine', avatarUrl: '/avatars/bot_wolf.jpg' },
  { id: 'ludo_bot_tiger', username: 'AmberTiger', avatarUrl: '/avatars/bot_tiger.jpg' },
];

export type ClientLudoMatchView = Omit<LudoMatch, 'serverSeed'> & {
  serverSeed?: string;
};

export function sanitizeLudoMatchForClient(match: LudoMatch): ClientLudoMatchView {
  const revealSeed = match.status === 'FINISHED' || match.status === 'CANCELLED';
  const copy: ClientLudoMatchView = { ...match };
  if (!revealSeed) {
    delete copy.serverSeed;
  }
  return copy;
}

export function getLudoHouseEdgePercent(): number {
  const configured = store.rainConfig.gameHouseEdges?.ludo;
  const fallback = DEFAULT_GAME_HOUSE_EDGES.ludo ?? 2;
  const val = typeof configured === 'number' && Number.isFinite(configured) ? configured : fallback;
  return Math.min(25, Math.max(0.1, Math.round(val * 100) / 100));
}

function getWalletBalance(user: UserRecord, walletType: WalletType): number {
  if (walletType === 'bonus') return user.bonusBalanceUsdt || 0;
  if (walletType === 'rain') return user.rainBalanceUsdt || 0;
  return user.balances.USDT || 0;
}

function addWalletBalance(user: UserRecord, walletType: WalletType, delta: number): void {
  const current = getWalletBalance(user, walletType);
  const next = roundCrypto('USDT', Math.max(0, current + delta));
  if (walletType === 'bonus') {
    user.bonusBalanceUsdt = next;
  } else if (walletType === 'rain') {
    user.rainBalanceUsdt = next;
  } else {
    user.balances.USDT = next;
  }
}

function walletLabel(walletType: WalletType): string {
  if (walletType === 'rain') return 'Rain Wallet';
  if (walletType === 'bonus') return 'Bonus Wallet';
  return 'Main Wallet';
}

function createInitialSeatTokens() {
  return [0, 1, 2, 3].map((id) => ({ id, progress: -1 }));
}

function makeSeat(params: {
  seatIndex: number;
  userId: string;
  username: string;
  avatarUrl?: string;
  isBot: boolean;
  joinedAt: number;
}): LudoSeat {
  return {
    seatIndex: params.seatIndex,
    color: LUDO_SEAT_COLORS[params.seatIndex] || 'red',
    userId: params.userId,
    username: params.username,
    avatarUrl: params.avatarUrl,
    isBot: params.isBot,
    joinedAt: params.joinedAt,
    tokens: createInitialSeatTokens(),
    finishedCount: 0,
    capturesCount: 0,
    forfeited: false,
  };
}

function ensureMatchList(): LudoMatch[] {
  if (!Array.isArray(store.ludoMatches)) {
    store.ludoMatches = [];
  }
  return store.ludoMatches;
}

function trimAndSaveMatch(match: LudoMatch) {
  const list = ensureMatchList();
  const idx = list.findIndex((m) => m.id === match.id);
  if (idx >= 0) {
    list[idx] = match;
  } else {
    list.unshift(match);
  }
  if (list.length > MAX_STORED_MATCHES) {
    const active = list.filter((m) => m.status === 'WAITING' || m.status === 'PLAYING');
    const finished = list
      .filter((m) => m.status !== 'WAITING' && m.status !== 'PLAYING')
      .slice(0, Math.max(10, MAX_STORED_MATCHES - active.length));
    store.ludoMatches = [...active, ...finished].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  saveNow();
  if (isDbLoaded()) {
    void upsertLudoMatchDb(match).catch((err) => console.error('[DB] ludo match upsert failed:', err));
  }
}

function pickBotsForMatch(count: number, excludeUsernames: Set<string>) {
  const pool = Object.values(store.bots || {}).filter(
    (b) => !excludeUsernames.has(b.username.toLowerCase())
  );
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const chosen: { id: string; username: string; avatarUrl: string }[] = [];
  for (const b of shuffled) {
    if (chosen.length >= count) break;
    chosen.push({
      id: b.id,
      username: b.username,
      avatarUrl: b.avatarUrl || pickRandomBotAvatar(),
    });
  }
  for (const fb of FALLBACK_LUDO_BOTS) {
    if (chosen.length >= count) break;
    if (
      excludeUsernames.has(fb.username.toLowerCase()) ||
      chosen.some((c) => c.username.toLowerCase() === fb.username.toLowerCase())
    ) {
      continue;
    }
    chosen.push(fb);
  }
  return chosen.slice(0, count);
}

export function listLudoLobbySummaries(): LudoLobbySummary[] {
  const list = ensureMatchList();
  return list
    .filter((m) => m.status !== 'CANCELLED')
    .sort((a, b) => {
      const rank = (s: LudoMatch['status']) => (s === 'WAITING' ? 0 : s === 'PLAYING' ? 1 : 2);
      const diff = rank(a.status) - rank(b.status);
      return diff !== 0 ? diff : b.updatedAt - a.updatedAt;
    })
    .slice(0, 30)
    .map((m) => ({
      id: m.id,
      mode: m.mode,
      playerCount: m.playerCount,
      stakeUsdt: m.stakeUsdt,
      walletType: m.walletType,
      potUsdt: m.potUsdt,
      winnerPayoutUsdt: m.winnerPayoutUsdt,
      status: m.status,
      hostUserId: m.hostUserId,
      hostUsername: m.hostUsername,
      seats: m.seats.map((s) => ({
        seatIndex: s.seatIndex,
        color: s.color,
        userId: s.userId,
        username: s.username,
        avatarUrl: s.avatarUrl,
        isBot: s.isBot,
        finishedCount: s.finishedCount,
      })),
      createdAt: m.createdAt,
      startedAt: m.startedAt,
    }));
}

export function getLudoMatchById(matchId: string): LudoMatch | null {
  return ensureMatchList().find((m) => m.id === matchId) || null;
}

export function getActiveLudoMatchForUser(userId: string): LudoMatch | null {
  return (
    ensureMatchList().find(
      (m) =>
        (m.status === 'WAITING' || m.status === 'PLAYING') &&
        m.seats.some((s) => s.userId === userId && !s.forfeited)
    ) || null
  );
}

function validateLudoCreateOrJoin(
  user: UserRecord,
  stakeUsdt: number,
  walletType: WalletType
): string | null {
  if (user.suspended) return 'Account is suspended.';
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin) {
    return settings.maintenanceMessage || 'Platform maintenance is in progress.';
  }
  if (settings?.disabledGames?.includes('ludo') && !user.isAdmin) {
    return 'PvP Ludo is currently paused by Admin.';
  }
  if (!Number.isFinite(stakeUsdt) || stakeUsdt <= 0) {
    return 'Stake amount must be positive.';
  }
  const minBet = settings?.minBetUsdt ?? 0.01;
  const maxBet = settings?.maxBetUsdt ?? 10_000;
  if (stakeUsdt + 1e-12 < minBet) return `Minimum stake is $${minBet.toFixed(2)} USDT.`;
  if (stakeUsdt - 1e-12 > maxBet) return `Maximum stake is $${maxBet.toFixed(2)} USDT.`;

  const existing = getActiveLudoMatchForUser(user.id);
  if (existing) {
    return 'Finish or leave your active Ludo match first.';
  }
  const available = getWalletBalance(user, walletType);
  if (available + 1e-12 < stakeUsdt) {
    return `Insufficient ${walletLabel(walletType)} balance.`;
  }
  return null;
}

async function recordLudoTx(
  user: UserRecord,
  type: 'bet' | 'payout',
  amount: number,
  details: string,
  walletType: WalletType
) {
  const tx = recordTransaction(user.id, type, 'USDT', amount, details, {
    walletType,
    status: 'approved',
  });
  if (isDbLoaded()) {
    await upsertTransactionDb(tx);
    await upsertUserDb(user);
  }
  notifyUserWalletUpdated(user.id);
  return tx;
}

function computeNextSeatIndex(match: LudoMatch, fromSeatIndex: number): number {
  const activeSeats = match.seats.filter((s) => !s.forfeited).map((s) => s.seatIndex);
  if (activeSeats.length === 0) return fromSeatIndex;
  const curIdx = activeSeats.indexOf(fromSeatIndex);
  if (curIdx === -1) return activeSeats[0];
  return activeSeats[(curIdx + 1) % activeSeats.length];
}

function advanceTurnToNextPlayer(match: LudoMatch, now = Date.now()) {
  match.currentTurnSeatIndex = computeNextSeatIndex(match, match.currentTurnSeatIndex);
  match.turnPhase = 'ROLL';
  match.diceValue = null;
  match.consecutiveSixes = 0;
  match.legalTokenIds = [];
  match.turnDeadlineAt = now + LUDO_TURN_TIMEOUT_MS;
  match.updatedAt = now;
}

function computeLegalTokenIds(seat: LudoSeat, diceValue: number): number[] {
  return seat.tokens
    .filter((t) => isLegalTokenMove(t.progress, diceValue))
    .map((t) => t.id);
}

export function chooseBestBotTokenId(match: LudoMatch, botSeat: LudoSeat, diceValue: number): number {
  const legalIds = computeLegalTokenIds(botSeat, diceValue);
  if (legalIds.length <= 1) return legalIds[0] ?? 0;

  let bestId = legalIds[0];
  let bestScore = -Infinity;

  for (const tid of legalIds) {
    const tok = botSeat.tokens.find((t) => t.id === tid)!;
    const fromP = tok.progress;
    const toP = getNextProgress(fromP, diceValue);
    let score = toP * 1.2;

    if (toP === 56) score += 220;
    else if (fromP === -1 && diceValue === 6) score += 110;
    else if (toP >= 51) score += 90;

    if (toP >= 0 && toP <= 50) {
      const targetGlobal = getGlobalTrackIndex(botSeat.seatIndex, toP);
      if (targetGlobal !== null) {
        if (LUDO_SAFE_GLOBAL_INDICES.has(targetGlobal)) {
          score += 65;
        } else {
          // Check capture opportunity
          for (const opp of match.seats) {
            if (opp.seatIndex === botSeat.seatIndex || opp.forfeited) continue;
            for (const oppTok of opp.tokens) {
              const oppGlobal = getGlobalTrackIndex(opp.seatIndex, oppTok.progress);
              if (oppGlobal === targetGlobal) {
                score += 180 + oppTok.progress * 0.8;
              }
            }
          }
        }
      }
    }

    // Slight penalty for leaving a safe spot unless capturing or entering home stretch
    if (fromP >= 0 && fromP <= 50) {
      const fromGlobal = getGlobalTrackIndex(botSeat.seatIndex, fromP);
      if (fromGlobal !== null && LUDO_SAFE_GLOBAL_INDICES.has(fromGlobal)) {
        score -= 18;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = tid;
    }
  }

  return bestId;
}

async function settleLudoMatchWinner(match: LudoMatch, winnerSeat: LudoSeat, reason: string, now = Date.now()) {
  match.status = 'FINISHED';
  match.winnerSeatIndex = winnerSeat.seatIndex;
  match.winnerUserId = winnerSeat.userId;
  match.winnerUsername = winnerSeat.username;
  match.turnPhase = 'ROLL';
  match.legalTokenIds = [];
  match.finishedAt = now;
  match.updatedAt = now;

  const humanWinner = !winnerSeat.isBot ? store.users[winnerSeat.userId] : undefined;
  const maxPayout = store.rainConfig.siteSettings?.maxPayoutUsdt ?? 250_000;
  const payout = roundCrypto('USDT', Math.min(maxPayout, Math.max(0, match.winnerPayoutUsdt)));

  if (humanWinner && payout > 0) {
    addWalletBalance(humanWinner, match.walletType, payout);
    await recordLudoTx(
      humanWinner,
      'payout',
      payout,
      `PvP Ludo victory (${match.playerCount}P ${match.mode.toUpperCase()} · ${reason}) -> +${payout.toFixed(2)} USDT (${walletLabel(match.walletType)})`,
      match.walletType
    );
  }

  const potMultiplier = Number(((match.winnerPayoutUsdt / Math.max(0.01, match.stakeUsdt))).toFixed(4));

  for (const seat of match.seats) {
    if (seat.isBot) continue;
    const player = store.users[seat.userId];
    if (!player) continue;

    const isWinner = seat.seatIndex === winnerSeat.seatIndex;
    const seatPayout = isWinner ? payout : 0;
    const betUsd = match.stakeUsdt;

    if (match.walletType === 'bonus' && (player.bonusWagerRemainingUsd || 0) > 0) {
      const used = Math.min(player.bonusWagerRemainingUsd, betUsd);
      player.bonusWagerRemainingUsd = player.bonusWagerRemainingUsd - used < 1e-6 ? 0 : player.bonusWagerRemainingUsd - used;
    } else if (match.walletType === 'rain' && (player.rainWagerRemainingUsd || 0) > 0) {
      const used = Math.min(player.rainWagerRemainingUsd, betUsd);
      player.rainWagerRemainingUsd = player.rainWagerRemainingUsd - used < 1e-6 ? 0 : player.rainWagerRemainingUsd - used;
    }
    player.wagerCompletedUsd = (player.wagerCompletedUsd || 0) + betUsd;

    if (!Array.isArray(player.wagerLedger)) player.wagerLedger = [];
    player.wagerLedger.push({ amountUsd: betUsd, odd: potMultiplier, at: now });
    applyWagerProgression(player, betUsd, potMultiplier, now);

    if (isDbLoaded()) {
      await upsertUserDb(player);
    }

    const bet: BetRecord = {
      id: `bet_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: player.id,
      username: player.username,
      avatarUrl: player.avatarUrl,
      game: 'ludo',
      currency: 'USDT',
      walletType: match.walletType,
      betAmount: match.stakeUsdt,
      betUsd,
      multiplier: isWinner ? potMultiplier : 0,
      payoutAmount: seatPayout,
      payoutUsd: seatPayout,
      profitAmount: roundCrypto('USDT', seatPayout - match.stakeUsdt),
      won: isWinner,
      qualifiesForWager: true,
      wagerCreditedUsd: betUsd,
      summary: isWinner
        ? `Won ${match.playerCount}P Ludo (${match.mode === 'bots' ? 'vs Bots' : 'PvP'}) · +${seatPayout.toFixed(2)} USDT`
        : `${winnerSeat.username} won ${match.playerCount}P Ludo`,
      serverSeedHash: match.serverSeedHash,
      serverSeedRevealed: match.serverSeed,
      clientSeed: match.clientSeed,
      nonce: match.rollCount,
      gameData: {
        matchId: match.id,
        mode: match.mode,
        playerCount: match.playerCount,
        winner: winnerSeat.username,
        color: seat.color,
        houseEdge: match.houseEdgePercent,
      },
      createdAt: now,
    };

    store.bets.unshift(bet);
    if (store.bets.length > 200) store.bets.length = 200;
    broadcastBet(bet);
    if (isDbLoaded()) {
      await upsertBetDb(bet);
    }
    notifyUserWalletUpdated(player.id);
  }
}

export async function createLudoMatch(
  user: UserRecord,
  params: {
    mode: LudoMode;
    playerCount: 2 | 3 | 4;
    stakeUsdt: number;
    walletType?: WalletType;
  }
): Promise<LudoMatch> {
  const mode: LudoMode = params.mode === 'bots' ? 'bots' : 'pvp';
  const playerCount: 2 | 3 | 4 = params.playerCount === 2 ? 2 : params.playerCount === 3 ? 3 : 4;
  const stakeUsdt = roundCrypto('USDT', Number(params.stakeUsdt));
  // PvP matches always use Main Wallet (0x wagering, no bonus rollover leakage); Bot matches support 3 wallets
  const walletType: WalletType =
    mode === 'pvp'
      ? 'main'
      : params.walletType === 'rain' || params.walletType === 'bonus'
        ? params.walletType
        : 'main';

  const err = validateLudoCreateOrJoin(user, stakeUsdt, walletType);
  if (err) throw new Error(err);

  const now = Date.now();
  const edge = getLudoHouseEdgePercent();
  const potUsdt = roundCrypto('USDT', stakeUsdt * playerCount);
  const winnerPayoutUsdt = roundCrypto('USDT', potUsdt * ((100 - edge) / 100));

  addWalletBalance(user, walletType, -stakeUsdt);
  await recordLudoTx(
    user,
    'bet',
    -stakeUsdt,
    `Ludo ${playerCount}P ${mode === 'pvp' ? 'PvP Lobby' : 'vs Bots'} entry (${walletLabel(walletType)})`,
    walletType
  );

  const seatLayout = getSeatIndicesForPlayerCount(playerCount);
  const hostSeat = makeSeat({
    seatIndex: seatLayout[0],
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    isBot: false,
    joinedAt: now,
  });

  const seats: LudoSeat[] = [hostSeat];
  if (mode === 'bots') {
    const bots = pickBotsForMatch(playerCount - 1, new Set([user.username.toLowerCase()]));
    for (let i = 1; i < seatLayout.length; i++) {
      const bot = bots[i - 1];
      seats.push(
        makeSeat({
          seatIndex: seatLayout[i],
          userId: bot.id,
          username: bot.username,
          avatarUrl: bot.avatarUrl,
          isBot: true,
          joinedAt: now,
        })
      );
    }
  }

  const serverSeed = generateServerSeed();
  const match: LudoMatch = {
    id: `ludo_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    mode,
    playerCount,
    stakeUsdt,
    walletType,
    houseEdgePercent: edge,
    potUsdt,
    winnerPayoutUsdt,
    status: mode === 'bots' ? 'PLAYING' : 'WAITING',
    hostUserId: user.id,
    hostUsername: user.username,
    seats,
    currentTurnSeatIndex: seatLayout[0],
    turnPhase: 'ROLL',
    diceValue: null,
    consecutiveSixes: 0,
    legalTokenIds: [],
    turnDeadlineAt: now + LUDO_TURN_TIMEOUT_MS,
    moveSeq: 0,
    lastMove: null,
    recentMoves: [],
    serverSeed,
    serverSeedHash: sha256Hex(serverSeed),
    clientSeed: generateClientSeed(),
    rollCount: 0,
    createdAt: now,
    startedAt: mode === 'bots' ? now : undefined,
    updatedAt: now,
  };

  trimAndSaveMatch(match);
  broadcastLudoLobbies();
  broadcastLudoMatch(match);
  return match;
}

export async function joinLudoMatch(user: UserRecord, matchId: string): Promise<LudoMatch> {
  const match = getLudoMatchById(matchId);
  if (!match) throw new Error('Ludo lobby not found.');
  if (match.mode !== 'pvp' || match.status !== 'WAITING') {
    throw new Error('This Ludo match is no longer open to join.');
  }
  if (match.seats.some((s) => s.userId === user.id)) {
    return match;
  }
  const seatLayout = getSeatIndicesForPlayerCount(match.playerCount);
  if (match.seats.length >= seatLayout.length) {
    throw new Error('This Ludo room is already full.');
  }

  const err = validateLudoCreateOrJoin(user, match.stakeUsdt, match.walletType);
  if (err) throw new Error(err);

  const now = Date.now();
  addWalletBalance(user, match.walletType, -match.stakeUsdt);
  await recordLudoTx(
    user,
    'bet',
    -match.stakeUsdt,
    `Joined PvP Ludo room #${match.id.slice(-6)} (${walletLabel(match.walletType)})`,
    match.walletType
  );

  const nextSeatIdx = seatLayout[match.seats.length];
  match.seats.push(
    makeSeat({
      seatIndex: nextSeatIdx,
      userId: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      isBot: false,
      joinedAt: now,
    })
  );

  if (match.seats.length === match.playerCount) {
    match.status = 'PLAYING';
    match.startedAt = now;
    match.currentTurnSeatIndex = match.seats[0].seatIndex;
    match.turnPhase = 'ROLL';
    match.turnDeadlineAt = now + LUDO_TURN_TIMEOUT_MS;
  }
  match.updatedAt = now;

  trimAndSaveMatch(match);
  broadcastLudoLobbies();
  broadcastLudoMatch(match);
  return match;
}

export async function leaveLudoMatch(user: UserRecord, matchId: string): Promise<LudoMatch> {
  const match = getLudoMatchById(matchId);
  if (!match) throw new Error('Ludo lobby not found.');
  if (match.status !== 'WAITING') {
    throw new Error('Active matches must be forfeited instead of left.');
  }
  const seatIdx = match.seats.findIndex((s) => s.userId === user.id);
  if (seatIdx === -1) throw new Error('You are not seated in this lobby.');

  const now = Date.now();
  if (match.hostUserId === user.id) {
    // Host leaving cancels room & refunds all seated players
    for (const s of match.seats) {
      if (s.isBot) continue;
      const p = store.users[s.userId];
      if (!p) continue;
      addWalletBalance(p, match.walletType, match.stakeUsdt);
      await recordLudoTx(
        p,
        'payout',
        match.stakeUsdt,
        `PvP Ludo room cancelled — full stake refunded`,
        match.walletType
      );
    }
    match.status = 'CANCELLED';
    match.finishedAt = now;
    match.updatedAt = now;
    trimAndSaveMatch(match);
    if (isDbLoaded()) {
      void deleteLudoMatchDb(match.id).catch(() => undefined);
    }
  } else {
    addWalletBalance(user, match.walletType, match.stakeUsdt);
    await recordLudoTx(
      user,
      'payout',
      match.stakeUsdt,
      `Left PvP Ludo room — stake refunded`,
      match.walletType
    );
    match.seats.splice(seatIdx, 1);
    match.updatedAt = now;
    trimAndSaveMatch(match);
  }

  broadcastLudoLobbies();
  broadcastLudoMatch(match);
  return match;
}

export async function forfeitLudoMatch(user: UserRecord, matchId: string): Promise<LudoMatch> {
  const match = getLudoMatchById(matchId);
  if (!match) throw new Error('Ludo match not found.');
  if (match.status === 'WAITING') {
    return leaveLudoMatch(user, matchId);
  }
  if (match.status !== 'PLAYING') {
    throw new Error('Match has already finished.');
  }
  const seat = match.seats.find((s) => s.userId === user.id && !s.forfeited);
  if (!seat) throw new Error('You are not an active player in this match.');

  const now = Date.now();
  seat.forfeited = true;

  const remaining = match.seats.filter((s) => !s.forfeited);
  if (remaining.length === 1) {
    await settleLudoMatchWinner(match, remaining[0], `${seat.username} forfeited`, now);
  } else if (match.currentTurnSeatIndex === seat.seatIndex) {
    advanceTurnToNextPlayer(match, now);
  } else {
    match.updatedAt = now;
  }

  trimAndSaveMatch(match);
  broadcastLudoLobbies();
  broadcastLudoMatch(match);
  return match;
}

export async function executeLudoRollForActor(
  actorUserId: string,
  matchId: string
): Promise<LudoMatch> {
  const match = getLudoMatchById(matchId);
  if (!match) throw new Error('Ludo match not found.');
  if (match.status !== 'PLAYING') throw new Error('Match is not active.');
  if (match.turnPhase !== 'ROLL') throw new Error('Select a pawn to move before rolling again.');

  const activeSeat = match.seats.find((s) => s.seatIndex === match.currentTurnSeatIndex);
  if (!activeSeat || activeSeat.forfeited) throw new Error('Invalid turn seat.');
  if (activeSeat.userId !== actorUserId) {
    throw new Error(`Wait for ${activeSeat.username} to finish their turn.`);
  }

  const now = Date.now();
  const f = fairFloat(match.serverSeed, match.clientSeed, match.rollCount, 'ludo');
  match.rollCount += 1;
  const diceValue = Math.min(6, Math.max(1, Math.floor(f * 6) + 1));
  match.diceValue = diceValue;

  const nextSixes = diceValue === 6 ? match.consecutiveSixes + 1 : 0;
  if (nextSixes >= 3) {
    const evt: LudoMoveEvent = {
      seq: ++match.moveSeq,
      seatIndex: activeSeat.seatIndex,
      color: activeSeat.color,
      username: activeSeat.username,
      dice: diceValue,
      tokenId: null,
      fromProgress: -1,
      toProgress: -1,
      captured: [],
      reachedHome: false,
      bonusTurn: false,
      reason: 'Rolled three 6s in a row — turn skipped',
      at: now,
    };
    match.lastMove = evt;
    match.recentMoves = [evt, ...match.recentMoves.slice(0, 15)];
    advanceTurnToNextPlayer(match, now);
    trimAndSaveMatch(match);
    broadcastLudoMatch(match);
    return match;
  }

  match.consecutiveSixes = nextSixes;
  const legal = computeLegalTokenIds(activeSeat, diceValue);

  if (legal.length === 0) {
    const evt: LudoMoveEvent = {
      seq: ++match.moveSeq,
      seatIndex: activeSeat.seatIndex,
      color: activeSeat.color,
      username: activeSeat.username,
      dice: diceValue,
      tokenId: null,
      fromProgress: -1,
      toProgress: -1,
      captured: [],
      reachedHome: false,
      bonusTurn: false,
      reason: `Rolled ${diceValue} with no legal pawn moves`,
      at: now,
    };
    match.lastMove = evt;
    match.recentMoves = [evt, ...match.recentMoves.slice(0, 15)];
    advanceTurnToNextPlayer(match, now);
    trimAndSaveMatch(match);
    broadcastLudoMatch(match);
    return match;
  }

  match.turnPhase = 'MOVE';
  match.legalTokenIds = legal;
  match.turnDeadlineAt = now + LUDO_TURN_TIMEOUT_MS;
  match.updatedAt = now;

  trimAndSaveMatch(match);
  broadcastLudoMatch(match);
  return match;
}

export async function executeLudoMoveForActor(
  actorUserId: string,
  matchId: string,
  tokenId: number
): Promise<LudoMatch> {
  const match = getLudoMatchById(matchId);
  if (!match) throw new Error('Ludo match not found.');
  if (match.status !== 'PLAYING') throw new Error('Match is not active.');
  if (match.turnPhase !== 'MOVE' || match.diceValue === null) {
    throw new Error('Roll the dice before moving a pawn.');
  }

  const activeSeat = match.seats.find((s) => s.seatIndex === match.currentTurnSeatIndex);
  if (!activeSeat || activeSeat.forfeited) throw new Error('Invalid turn seat.');
  if (activeSeat.userId !== actorUserId) {
    throw new Error(`It is ${activeSeat.username}'s turn.`);
  }

  const dice = match.diceValue;
  const token = activeSeat.tokens.find((t) => t.id === tokenId);
  if (!token || !isLegalTokenMove(token.progress, dice)) {
    throw new Error('Selected pawn cannot make that move.');
  }

  const now = Date.now();
  const fromProgress = token.progress;
  const toProgress = getNextProgress(fromProgress, dice);
  token.progress = toProgress;

  // Check captures on non-safe outer squares
  const capturedList: LudoMoveEvent['captured'] = [];
  if (toProgress >= 0 && toProgress <= 50) {
    const landingGlobal = getGlobalTrackIndex(activeSeat.seatIndex, toProgress);
    if (landingGlobal !== null && !LUDO_SAFE_GLOBAL_INDICES.has(landingGlobal)) {
      for (const opp of match.seats) {
        if (opp.seatIndex === activeSeat.seatIndex || opp.forfeited) continue;
        for (const oppTok of opp.tokens) {
          const oppGlobal = getGlobalTrackIndex(opp.seatIndex, oppTok.progress);
          if (oppGlobal === landingGlobal) {
            oppTok.progress = -1;
            activeSeat.capturesCount += 1;
            capturedList.push({
              seatIndex: opp.seatIndex,
              color: opp.color,
              tokenId: oppTok.id,
              username: opp.username,
            });
          }
        }
      }
    }
  }

  const reachedHome = toProgress === 56;
  if (reachedHome) {
    activeSeat.finishedCount = activeSeat.tokens.filter((t) => t.progress === 56).length;
  }

  const wonMatch = activeSeat.finishedCount >= 4;
  const bonusTurn = !wonMatch && (dice === 6 || capturedList.length > 0 || reachedHome);

  const evt: LudoMoveEvent = {
    seq: ++match.moveSeq,
    seatIndex: activeSeat.seatIndex,
    color: activeSeat.color,
    username: activeSeat.username,
    dice,
    tokenId: token.id,
    fromProgress,
    toProgress,
    captured: capturedList,
    reachedHome,
    bonusTurn,
    at: now,
  };
  match.lastMove = evt;
  match.recentMoves = [evt, ...match.recentMoves.slice(0, 15)];

  if (wonMatch) {
    await settleLudoMatchWinner(match, activeSeat, 'all 4 pawns home', now);
    trimAndSaveMatch(match);
    broadcastLudoLobbies();
    broadcastLudoMatch(match);
    return match;
  }

  if (bonusTurn) {
    match.turnPhase = 'ROLL';
    match.diceValue = null;
    match.legalTokenIds = [];
    if (dice !== 6) {
      match.consecutiveSixes = 0;
    }
    match.turnDeadlineAt = now + LUDO_TURN_TIMEOUT_MS;
    match.updatedAt = now;
  } else {
    advanceTurnToNextPlayer(match, now);
  }

  trimAndSaveMatch(match);
  broadcastLudoMatch(match);
  return match;
}

const botTickBusy = new Set<string>();

export async function reconcileLudoMatchesTick(): Promise<void> {
  const list = ensureMatchList();
  const now = Date.now();

  for (const match of list) {
    if (match.status !== 'PLAYING') continue;
    if (botTickBusy.has(match.id)) continue;

    const activeSeat = match.seats.find((s) => s.seatIndex === match.currentTurnSeatIndex);
    if (!activeSeat || activeSeat.forfeited) continue;

    if (activeSeat.isBot) {
      const elapsed = now - match.updatedAt;
      const neededDelay = match.turnPhase === 'ROLL' ? BOT_ROLL_DELAY_MS : BOT_MOVE_DELAY_MS;
      if (elapsed < neededDelay) continue;

      botTickBusy.add(match.id);
      try {
        if (match.turnPhase === 'ROLL') {
          await executeLudoRollForActor(activeSeat.userId, match.id);
        } else if (match.turnPhase === 'MOVE' && match.diceValue !== null) {
          const pick = chooseBestBotTokenId(match, activeSeat, match.diceValue);
          await executeLudoMoveForActor(activeSeat.userId, match.id, pick);
        }
      } catch (err) {
        console.error('[Ludo] bot tick error:', err);
      } finally {
        botTickBusy.delete(match.id);
      }
      continue;
    }

    // AFK timeout auto-play safeguard so human stalls never freeze PvP rooms
    if (now >= match.turnDeadlineAt) {
      botTickBusy.add(match.id);
      try {
        if (match.turnPhase === 'ROLL') {
          await executeLudoRollForActor(activeSeat.userId, match.id);
        } else if (match.turnPhase === 'MOVE' && match.diceValue !== null) {
          const pick = chooseBestBotTokenId(match, activeSeat, match.diceValue);
          await executeLudoMoveForActor(activeSeat.userId, match.id, pick);
        }
      } catch (err) {
        console.error('[Ludo] AFK auto-play error:', err);
      } finally {
        botTickBusy.delete(match.id);
      }
    }
  }
}
