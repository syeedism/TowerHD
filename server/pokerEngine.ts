import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPassword, verifyPassword } from './cryptoUtils.ts';
import { isDbLoaded, recordTransaction, roundCrypto, saveNow, store } from './store.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { broadcastEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { evaluateBestPokerHand } from './pokerHandEvaluator.ts';
import type {
  PokerActionType,
  PokerCard,
  PokerRank,
  PokerSeatPublic,
  PokerSuit,
  PokerTableDetail,
  PokerTableKind,
  PokerTableSummary,
  PokerTableVariant,
  PokerTournamentPayout,
  UserRecord,
} from './types.ts';

interface InternalPokerSeat {
  seatIndex: number;
  userId: string;
  username: string;
  avatarUrl?: string;
  stack: number;
  currentBet: number;
  totalHandContribution: number;
  folded: boolean;
  allIn: boolean;
  hasActedThisStreet: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  holeCards: PokerCard[];
  lastAction?: string;
  handCategory?: string;
  eliminated?: boolean;
  finishPlace?: number;
}

interface InternalPokerTable extends Omit<PokerTableDetail, 'seats'> {
  seats: InternalPokerSeat[];
  deck: PokerCard[];
  dealerSeatIndex: number;
  blindLevelStartedAtMs: number | null;
  pendingRunout: boolean;
  passcodeHash?: string;
}

const DATA_DIR = process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME ? path.join(os.tmpdir(), 'hourdrop-poker-data') : path.resolve(process.cwd(), '.data');
const POKER_DB_FILE = path.join(DATA_DIR, 'poker-tables.json');

const TURN_DURATION_MS = 25_000;
const NEXT_HAND_DELAY_MS = 4_200;
const RUNOUT_STEP_DELAY_MS = 1_100;

const scheduledTimeouts = new Map<string, NodeJS.Timeout>();
let watchdogStarted = false;

function roundUsdt(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function makeShareCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function createSeedTable(opts: {
  id: string;
  name: string;
  kind: PokerTableKind;
  variant: PokerTableVariant;
  isOfficial: boolean;
  isPromotional: boolean;
  promoNote?: string;
  smallBlind: number;
  bigBlind: number;
  minBuyIn: number;
  maxBuyIn: number;
  startingStack: number;
  tournamentBuyIn: number;
  guaranteedPrize: number;
  blindIntervalMinutes: number;
  maxSeats: number;
  shareCode: string;
}): InternalPokerTable {
  return {
    id: opts.id,
    name: opts.name,
    kind: opts.kind,
    variant: opts.variant,
    isOfficial: opts.isOfficial,
    isPromotional: opts.isPromotional,
    promoNote: opts.promoNote,
    shareCode: opts.shareCode,
    createdByUserId: 'system',
    createdByUsername: 'Hourdrop House',
    smallBlind: opts.smallBlind,
    bigBlind: opts.bigBlind,
    minBuyIn: opts.minBuyIn,
    maxBuyIn: opts.maxBuyIn,
    startingStack: opts.startingStack,
    tournamentBuyIn: opts.tournamentBuyIn,
    guaranteedPrize: opts.guaranteedPrize,
    prizePool: opts.guaranteedPrize,
    blindIntervalMinutes: opts.blindIntervalMinutes,
    blindLevel: 1,
    maxSeats: opts.maxSeats,
    seatedCount: 0,
    registeredCount: 0,
    isPasscodeProtected: false,
    hostFundedPrize: false,
    status: 'open',
    stage: 'waiting',
    pot: 0,
    createdAt: new Date().toISOString(),
    seats: [],
    communityCards: [],
    currentTurnSeat: null,
    turnDeadlineMs: null,
    minRaiseTo: roundUsdt(opts.bigBlind * 2),
    highestBet: 0,
    handNumber: 0,
    actionLog: ['Table opened and awaiting players.'],
    registeredUserIds: [],
    deck: [],
    dealerSeatIndex: 0,
    blindLevelStartedAtMs: null,
    pendingRunout: false,
  };
}

function createInitialTables(): InternalPokerTable[] {
  return [
    createSeedTable({
      id: 'pkr_micro_emerald',
      name: 'Emerald Micro Ring',
      kind: 'cash',
      variant: 'texas_holdem',
      isOfficial: false,
      isPromotional: false,
      smallBlind: 0.25,
      bigBlind: 0.5,
      minBuyIn: 10,
      maxBuyIn: 50,
      startingStack: 0,
      tournamentBuyIn: 0,
      guaranteedPrize: 0,
      blindIntervalMinutes: 0,
      maxSeats: 6,
      shareCode: 'MICRO50',
    }),
    createSeedTable({
      id: 'pkr_mid_velvet',
      name: 'Velvet Mid-Stakes',
      kind: 'cash',
      variant: 'texas_holdem',
      isOfficial: false,
      isPromotional: false,
      smallBlind: 1,
      bigBlind: 2,
      minBuyIn: 40,
      maxBuyIn: 200,
      startingStack: 0,
      tournamentBuyIn: 0,
      guaranteedPrize: 0,
      blindIntervalMinutes: 0,
      maxSeats: 6,
      shareCode: 'MID200',
    }),
    createSeedTable({
      id: 'pkr_promo_happyhour',
      name: 'House Promo Cash Table',
      kind: 'cash',
      variant: 'texas_holdem',
      isOfficial: true,
      isPromotional: true,
      promoNote: 'Zero rake · Featured house table',
      smallBlind: 0.5,
      bigBlind: 1,
      minBuyIn: 20,
      maxBuyIn: 100,
      startingStack: 0,
      tournamentBuyIn: 0,
      guaranteedPrize: 0,
      blindIntervalMinutes: 0,
      maxSeats: 6,
      shareCode: 'PROMO1',
    }),
    createSeedTable({
      id: 'pkr_aof_turbo',
      name: 'All-In or Fold Turbo',
      kind: 'cash',
      variant: 'all_in_fold',
      isOfficial: true,
      isPromotional: false,
      promoNote: 'Push or Fold only · Fast 4-max action',
      smallBlind: 1,
      bigBlind: 2,
      minBuyIn: 16,
      maxBuyIn: 32,
      startingStack: 0,
      tournamentBuyIn: 0,
      guaranteedPrize: 0,
      blindIntervalMinutes: 0,
      maxSeats: 4,
      shareCode: 'AOF200',
    }),
    createSeedTable({
      id: 'pkr_official_sunday',
      name: 'Hourdrop Official Main Event',
      kind: 'tournament',
      variant: 'texas_holdem',
      isOfficial: true,
      isPromotional: true,
      promoNote: '$250 USDT House Added Prize Pool',
      smallBlind: 25,
      bigBlind: 50,
      minBuyIn: 0,
      maxBuyIn: 0,
      startingStack: 3000,
      tournamentBuyIn: 10,
      guaranteedPrize: 250,
      blindIntervalMinutes: 4,
      maxSeats: 6,
      shareCode: 'MAIN250',
    }),
  ];
}

function loadPokerTables(): InternalPokerTable[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(POKER_DB_FILE)) {
      const init = createInitialTables();
      fs.writeFileSync(POKER_DB_FILE, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    const raw = fs.readFileSync(POKER_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as InternalPokerTable[];
    if (!Array.isArray(parsed)) return createInitialTables();
    for (const table of parsed) {
      if (table.status === 'running' && table.stage !== 'waiting' && table.currentTurnSeat !== null) {
        table.turnDeadlineMs = Date.now() + TURN_DURATION_MS;
      }
      table.pendingRunout = false;
      table.isPasscodeProtected = Boolean(table.passcodeHash);
    }
    return parsed;
  } catch {
    return createInitialTables();
  }
}

const pokerTables: InternalPokerTable[] = loadPokerTables();

let savePending = false;
function persistPokerTables(): void {
  if (savePending) return;
  savePending = true;
  setTimeout(() => {
    savePending = false;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${POKER_DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(pokerTables, null, 2), 'utf8');
      fs.renameSync(tmp, POKER_DB_FILE);
    } catch {
      // Ignore transient disk write failures
    }
  }, 80);
}

async function applyUserUsdtDelta(
  user: UserRecord,
  deltaUsdt: number,
  txType: 'bet' | 'payout',
  details: string
): Promise<void> {
  user.balances.USDT = roundCrypto('USDT', Math.max(0, (user.balances.USDT || 0) + deltaUsdt));
  const tx = recordTransaction(user.id, txType, 'USDT', Math.abs(deltaUsdt), details, {
    walletType: 'main',
    status: 'approved',
  });
  saveNow();
  if (isDbLoaded()) {
    await upsertTransactionDb(tx).catch((err) => console.error('[DB] poker tx upsert failed:', err));
    await upsertUserDb(user).catch((err) => console.error('[DB] poker user upsert failed:', err));
  }
  notifyUserWalletUpdated(user.id);
}

function broadcastPokerLobby(): void {
  broadcastEvent('poker:lobbies', listPokerTableSummaries());
}

function broadcastPokerTableUpdated(tableId: string): void {
  broadcastEvent('poker:table', { tableId, ts: Date.now() });
}

function clearTableTimeout(tableId: string): void {
  const existing = scheduledTimeouts.get(tableId);
  if (existing) {
    clearTimeout(existing);
    scheduledTimeouts.delete(tableId);
  }
}

function createShuffledDeck(): PokerCard[] {
  const suits: PokerSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const ranks: PokerRank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const deck: PokerCard[] = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function pushLog(table: InternalPokerTable, line: string): void {
  table.actionLog = [line, ...table.actionLog].slice(0, 30);
}

export function getPokerTableSummary(table: InternalPokerTable): PokerTableSummary {
  const activeSeats = table.seats.filter((s) => !s.eliminated);
  return {
    id: table.id,
    name: table.name,
    kind: table.kind,
    variant: table.variant,
    isOfficial: table.isOfficial,
    isPromotional: table.isPromotional,
    promoNote: table.promoNote,
    shareCode: table.shareCode,
    createdByUserId: table.createdByUserId,
    createdByUsername: table.createdByUsername,
    smallBlind: table.smallBlind,
    bigBlind: table.bigBlind,
    minBuyIn: table.minBuyIn,
    maxBuyIn: table.maxBuyIn,
    startingStack: table.startingStack,
    tournamentBuyIn: table.tournamentBuyIn,
    guaranteedPrize: table.guaranteedPrize,
    prizePool: table.prizePool,
    blindIntervalMinutes: table.blindIntervalMinutes,
    blindLevel: table.blindLevel,
    maxSeats: table.maxSeats,
    seatedCount: activeSeats.length,
    registeredCount: table.registeredUserIds.length,
    isPasscodeProtected: Boolean(table.passcodeHash),
    hostFundedPrize: Boolean(table.hostFundedPrize),
    status: table.status,
    stage: table.stage,
    pot: table.pot,
    winnersSummary: table.winnersSummary,
    createdAt: table.createdAt,
  };
}

export function listPokerTableSummaries(): PokerTableSummary[] {
  return pokerTables.map(getPokerTableSummary);
}

export function findPokerTable(idOrCode: string): InternalPokerTable | undefined {
  const param = idOrCode.trim();
  return pokerTables.find(
    (t) => t.id === param || t.shareCode.toUpperCase() === param.toUpperCase()
  );
}

export function getPublicPokerTableDetail(
  table: InternalPokerTable,
  viewerUserId: string | null
): PokerTableDetail {
  const nonFoldedRemaining = table.seats.filter((s) => !s.eliminated && !s.folded).length;
  const revealAllShowdown = table.stage === 'showdown' && nonFoldedRemaining > 1;

  const publicSeats: PokerSeatPublic[] = table.seats.map((s) => {
    const canSeeCards =
      s.userId === viewerUserId || (revealAllShowdown && !s.folded && !s.eliminated);
    return {
      seatIndex: s.seatIndex,
      userId: s.userId,
      username: s.username,
      avatarUrl: s.avatarUrl,
      stack: s.stack,
      currentBet: s.currentBet,
      totalHandContribution: s.totalHandContribution,
      folded: s.folded,
      allIn: s.allIn,
      isDealer: s.isDealer,
      isSmallBlind: s.isSmallBlind,
      isBigBlind: s.isBigBlind,
      holeCards: canSeeCards && s.holeCards.length > 0 ? s.holeCards : null,
      lastAction: s.lastAction,
      handCategory: s.handCategory,
      eliminated: s.eliminated,
      finishPlace: s.finishPlace,
    };
  });

  return {
    ...getPokerTableSummary(table),
    seats: publicSeats,
    communityCards: table.communityCards,
    currentTurnSeat: table.currentTurnSeat,
    turnDeadlineMs: table.turnDeadlineMs,
    minRaiseTo: table.minRaiseTo,
    highestBet: table.highestBet,
    handNumber: table.handNumber,
    actionLog: table.actionLog,
    registeredUserIds: table.registeredUserIds,
    payouts: table.payouts,
  };
}

function getSortedActiveSeats(table: InternalPokerTable): InternalPokerSeat[] {
  return [...table.seats]
    .filter((s) => !s.eliminated && s.stack >= 0)
    .sort((a, b) => a.seatIndex - b.seatIndex);
}

function findNextSeatIndex(
  seats: InternalPokerSeat[],
  afterSeatIndex: number,
  predicate: (s: InternalPokerSeat) => boolean
): number | null {
  if (seats.length === 0) return null;
  const sorted = [...seats].sort((a, b) => a.seatIndex - b.seatIndex);
  const afterPos = sorted.findIndex((s) => s.seatIndex > afterSeatIndex);
  const ordered =
    afterPos === -1 ? sorted : [...sorted.slice(afterPos), ...sorted.slice(0, afterPos)];
  const found = ordered.find(predicate);
  return found ? found.seatIndex : null;
}

function checkTournamentBlindEscalation(table: InternalPokerTable): void {
  if (table.kind !== 'tournament' || table.status !== 'running') return;
  if (!table.blindLevelStartedAtMs || table.blindIntervalMinutes <= 0) return;

  const elapsedMs = Date.now() - table.blindLevelStartedAtMs;
  const intervalMs = table.blindIntervalMinutes * 60_000;
  if (elapsedMs >= intervalMs) {
    table.blindLevel += 1;
    table.smallBlind = roundUsdt(table.smallBlind * 2);
    table.bigBlind = roundUsdt(table.bigBlind * 2);
    table.blindLevelStartedAtMs = Date.now();
    pushLog(table, `Blind Level ${table.blindLevel}: Blinds increased to ${table.smallBlind}/${table.bigBlind}.`);
  }
}

function formatTableVal(table: InternalPokerTable, v: number): string {
  return table.kind === 'cash' ? `$${roundUsdt(v).toFixed(2)}` : `${Math.round(v).toLocaleString()}`;
}

function roundTableVal(table: InternalPokerTable, v: number): number {
  return table.kind === 'cash' ? roundUsdt(v) : Math.floor(v);
}

export function startPokerHand(table: InternalPokerTable): void {
  clearTableTimeout(table.id);
  table.pendingRunout = false;

  if (table.kind === 'cash') {
    const busted = table.seats.filter((s) => s.stack <= 0.001);
    if (busted.length > 0) {
      for (const b of busted) {
        pushLog(table, `${b.username} left the seat ($0.00 remaining).`);
      }
      table.seats = table.seats.filter((s) => s.stack > 0.001);
    }
  }

  const contenders = getSortedActiveSeats(table).filter((s) => s.stack > 0);
  if (contenders.length < 2) {
    table.stage = 'waiting';
    table.currentTurnSeat = null;
    table.turnDeadlineMs = null;
    table.communityCards = [];
    table.pot = 0;
    if (table.kind === 'cash') {
      table.status = 'open';
    }
    persistPokerTables();
    broadcastPokerTableUpdated(table.id);
    broadcastPokerLobby();
    return;
  }

  checkTournamentBlindEscalation(table);

  table.handNumber += 1;
  table.status = 'running';
  table.stage = 'preflop';
  table.communityCards = [];
  table.pot = 0;
  table.winnersSummary = undefined;
  table.deck = createShuffledDeck();

  for (const seat of table.seats) {
    seat.currentBet = 0;
    seat.totalHandContribution = 0;
    seat.folded = Boolean(seat.eliminated || seat.stack <= 0);
    seat.allIn = false;
    seat.hasActedThisStreet = false;
    seat.isDealer = false;
    seat.isSmallBlind = false;
    seat.isBigBlind = false;
    seat.holeCards = [];
    seat.lastAction = undefined;
    seat.handCategory = undefined;
  }

  const nextDealerIdx =
    table.handNumber === 1
      ? contenders[0].seatIndex
      : findNextSeatIndex(contenders, table.dealerSeatIndex, () => true) ?? contenders[0].seatIndex;
  table.dealerSeatIndex = nextDealerIdx;
  const dealerSeat = contenders.find((s) => s.seatIndex === nextDealerIdx)!;
  dealerSeat.isDealer = true;

  let sbSeat: InternalPokerSeat;
  let bbSeat: InternalPokerSeat;

  if (contenders.length === 2) {
    sbSeat = dealerSeat;
    const bbIdx = findNextSeatIndex(contenders, sbSeat.seatIndex, () => true)!;
    bbSeat = contenders.find((s) => s.seatIndex === bbIdx)!;
  } else {
    const sbIdx = findNextSeatIndex(contenders, dealerSeat.seatIndex, () => true)!;
    sbSeat = contenders.find((s) => s.seatIndex === sbIdx)!;
    const bbIdx = findNextSeatIndex(contenders, sbSeat.seatIndex, () => true)!;
    bbSeat = contenders.find((s) => s.seatIndex === bbIdx)!;
  }

  sbSeat.isSmallBlind = true;
  bbSeat.isBigBlind = true;

  const postBlind = (seat: InternalPokerSeat, amount: number, label: string) => {
    const posted = roundTableVal(table, Math.min(seat.stack, amount));
    seat.stack = roundTableVal(table, seat.stack - posted);
    seat.currentBet = posted;
    seat.totalHandContribution = posted;
    table.pot = roundTableVal(table, table.pot + posted);
    if (seat.stack <= 0) seat.allIn = true;
    seat.lastAction = `${label} ${formatTableVal(table, posted)}`;
  };

  postBlind(sbSeat, table.smallBlind, 'SB');
  postBlind(bbSeat, table.bigBlind, 'BB');

  table.highestBet = Math.max(sbSeat.currentBet, bbSeat.currentBet);
  table.minRaiseTo = roundTableVal(
    table,
    Math.max(table.bigBlind * 2, table.highestBet + table.bigBlind)
  );

  for (const seat of contenders) {
    seat.holeCards = [table.deck.pop()!, table.deck.pop()!];
  }

  const firstTurn = findNextSeatIndex(
    contenders,
    bbSeat.seatIndex,
    (s) => !s.folded && !s.allIn
  );

  pushLog(
    table,
    `Hand #${table.handNumber} dealt (${formatTableVal(table, table.smallBlind)}/${formatTableVal(table, table.bigBlind)}).`
  );

  if (firstTurn === null) {
    triggerAllInRunout(table);
    return;
  }

  table.currentTurnSeat = firstTurn;
  table.turnDeadlineMs = Date.now() + TURN_DURATION_MS;
  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  broadcastPokerLobby();
}

function resolveShowdown(table: InternalPokerTable): void {
  clearTableTimeout(table.id);
  table.pendingRunout = false;
  table.stage = 'showdown';
  table.currentTurnSeat = null;
  table.turnDeadlineMs = null;

  const contenders = table.seats.filter((s) => !s.eliminated && !s.folded);

  if (contenders.length === 1) {
    const winner = contenders[0];
    winner.stack = roundTableVal(table, winner.stack + table.pot);
    table.winnersSummary = `${winner.username} won ${formatTableVal(table, table.pot)} (opponents folded)`;
    pushLog(table, table.winnersSummary);
    finalizeHandAndScheduleNext(table);
    return;
  }

  const evaluations = new Map<string, { score: number; categoryName: string }>();
  for (const seat of contenders) {
    const evalRes = evaluateBestPokerHand([...seat.holeCards, ...table.communityCards]);
    seat.handCategory = evalRes.categoryName;
    evaluations.set(seat.userId, {
      score: evalRes.score,
      categoryName: evalRes.categoryName,
    });
  }

  const contributors = table.seats.filter((s) => s.totalHandContribution > 0);
  const uniqueLevels = Array.from(
    new Set(contributors.map((s) => s.totalHandContribution))
  ).sort((a, b) => a - b);

  let prevLevel = 0;
  const payoutsByUser = new Map<string, number>();

  for (const level of uniqueLevels) {
    const slice = roundTableVal(table, level - prevLevel);
    if (slice <= 0) continue;

    const sliceContributors = contributors.filter((s) => s.totalHandContribution >= level);
    const potSliceAmount = roundTableVal(table, slice * sliceContributors.length);
    const eligibleContenders = sliceContributors.filter((s) => !s.folded && !s.eliminated);

    if (eligibleContenders.length === 0) {
      const fallback = contenders[0];
      payoutsByUser.set(
        fallback.userId,
        roundTableVal(table, (payoutsByUser.get(fallback.userId) ?? 0) + potSliceAmount)
      );
    } else {
      let bestScore = -1;
      for (const ec of eligibleContenders) {
        const sc = evaluations.get(ec.userId)?.score ?? 0;
        if (sc > bestScore) bestScore = sc;
      }
      const sliceWinners = eligibleContenders.filter(
        (ec) => (evaluations.get(ec.userId)?.score ?? 0) === bestScore
      );
      const share = roundTableVal(table, potSliceAmount / sliceWinners.length);
      for (let i = 0; i < sliceWinners.length; i++) {
        const sw = sliceWinners[i];
        const amt =
          i === sliceWinners.length - 1
            ? roundTableVal(table, potSliceAmount - share * (sliceWinners.length - 1))
            : share;
        payoutsByUser.set(sw.userId, roundTableVal(table, (payoutsByUser.get(sw.userId) ?? 0) + amt));
      }
    }
    prevLevel = level;
  }

  const summaryParts: string[] = [];
  for (const [userId, wonAmount] of payoutsByUser.entries()) {
    const seat = table.seats.find((s) => s.userId === userId);
    if (seat && wonAmount > 0) {
      seat.stack = roundTableVal(table, seat.stack + wonAmount);
      summaryParts.push(
        `${seat.username} won ${formatTableVal(table, wonAmount)} (${seat.handCategory ?? 'Best Hand'})`
      );
    }
  }

  table.winnersSummary = summaryParts.join(' · ') || 'Pot settled';
  pushLog(table, table.winnersSummary);
  finalizeHandAndScheduleNext(table);
}

function finalizeHandAndScheduleNext(table: InternalPokerTable): void {
  if (table.kind === 'tournament' && table.status === 'running') {
    const activeBefore = table.seats.filter((s) => !s.eliminated);
    const newlyBusted = activeBefore.filter((s) => s.stack <= 0);

    if (newlyBusted.length > 0) {
      let nextPlace = activeBefore.length;
      for (const busted of newlyBusted) {
        busted.eliminated = true;
        busted.finishPlace = nextPlace;
        nextPlace -= 1;
        pushLog(table, `${busted.username} was eliminated in #${busted.finishPlace} place.`);
      }
    }

    const survivors = table.seats.filter((s) => !s.eliminated && s.stack > 0);
    if (survivors.length === 1) {
      const champ = survivors[0];
      champ.finishPlace = 1;
      table.status = 'finished';
      table.currentTurnSeat = null;
      table.turnDeadlineMs = null;

      const runnerUp = table.seats
        .filter((s) => s.finishPlace === 2)
        .sort((a, b) => (a.finishPlace ?? 99) - (b.finishPlace ?? 99))[0];

      const payouts: PokerTournamentPayout[] = [];
      const totalEntrants = table.seats.length;

      if (totalEntrants >= 4 && runnerUp && table.prizePool > 0) {
        const firstPrize = roundUsdt(table.prizePool * 0.7);
        const secondPrize = roundUsdt(table.prizePool - firstPrize);
        payouts.push({ userId: champ.userId, username: champ.username, place: 1, amount: firstPrize });
        payouts.push({ userId: runnerUp.userId, username: runnerUp.username, place: 2, amount: secondPrize });
      } else {
        payouts.push({
          userId: champ.userId,
          username: champ.username,
          place: 1,
          amount: roundUsdt(table.prizePool),
        });
      }

      table.payouts = payouts;
      for (const p of payouts) {
        const u = store.users[p.userId];
        if (u && p.amount > 0) {
          void applyUserUsdtDelta(
            u,
            p.amount,
            'payout',
            `Poker tournament #${p.place} payout: ${table.name}`
          );
        }
      }

      table.winnersSummary = `Tournament Champion: ${champ.username} won $${payouts[0].amount.toFixed(2)} USDT!`;
      pushLog(table, table.winnersSummary);
      persistPokerTables();
      broadcastPokerTableUpdated(table.id);
      broadcastPokerLobby();
      return;
    }
  }

  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  broadcastPokerLobby();

  const timer = setTimeout(() => {
    scheduledTimeouts.delete(table.id);
    const current = pokerTables.find((t) => t.id === table.id);
    if (!current || current.status === 'finished') return;
    startPokerHand(current);
  }, NEXT_HAND_DELAY_MS);
  scheduledTimeouts.set(table.id, timer);
}

function triggerAllInRunout(table: InternalPokerTable): void {
  clearTableTimeout(table.id);
  table.pendingRunout = true;
  table.currentTurnSeat = null;
  table.turnDeadlineMs = null;

  const stepRunout = () => {
    const t = pokerTables.find((x) => x.id === table.id);
    if (!t || t.stage === 'showdown' || t.stage === 'waiting') return;

    if (t.stage === 'preflop') {
      t.stage = 'flop';
      t.communityCards.push(t.deck.pop()!, t.deck.pop()!, t.deck.pop()!);
      pushLog(t, 'All-in runout: Flop dealt.');
    } else if (t.stage === 'flop') {
      t.stage = 'turn';
      t.communityCards.push(t.deck.pop()!);
      pushLog(t, 'All-in runout: Turn dealt.');
    } else if (t.stage === 'turn') {
      t.stage = 'river';
      t.communityCards.push(t.deck.pop()!);
      pushLog(t, 'All-in runout: River dealt.');
    } else if (t.stage === 'river') {
      resolveShowdown(t);
      return;
    }

    persistPokerTables();
    broadcastPokerTableUpdated(t.id);

    const nextTimer = setTimeout(stepRunout, RUNOUT_STEP_DELAY_MS);
    scheduledTimeouts.set(t.id, nextTimer);
  };

  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  const timer = setTimeout(stepRunout, RUNOUT_STEP_DELAY_MS);
  scheduledTimeouts.set(table.id, timer);
}

function advanceStreetOrShowdown(table: InternalPokerTable): void {
  const activeNotFolded = table.seats.filter((s) => !s.eliminated && !s.folded);
  if (activeNotFolded.length <= 1) {
    resolveShowdown(table);
    return;
  }

  const canStillBet = activeNotFolded.filter((s) => !s.allIn);
  if (canStillBet.length <= 1) {
    if (table.stage === 'river') {
      resolveShowdown(table);
    } else {
      triggerAllInRunout(table);
    }
    return;
  }

  if (table.stage === 'river') {
    resolveShowdown(table);
    return;
  }

  for (const s of table.seats) {
    s.currentBet = 0;
    s.hasActedThisStreet = false;
    if (!s.folded && !s.allIn && !s.eliminated) {
      s.lastAction = undefined;
    }
  }
  table.highestBet = 0;
  table.minRaiseTo = table.bigBlind;

  if (table.stage === 'preflop') {
    table.stage = 'flop';
    table.communityCards.push(table.deck.pop()!, table.deck.pop()!, table.deck.pop()!);
    pushLog(table, 'Flop dealt.');
  } else if (table.stage === 'flop') {
    table.stage = 'turn';
    table.communityCards.push(table.deck.pop()!);
    pushLog(table, 'Turn dealt.');
  } else if (table.stage === 'turn') {
    table.stage = 'river';
    table.communityCards.push(table.deck.pop()!);
    pushLog(table, 'River dealt.');
  }

  const firstToAct = findNextSeatIndex(
    activeNotFolded,
    table.dealerSeatIndex,
    (s) => !s.folded && !s.allIn
  );
  table.currentTurnSeat = firstToAct;
  table.turnDeadlineMs = Date.now() + TURN_DURATION_MS;
  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
}

export function performPokerAction(
  tableId: string,
  userId: string,
  action: PokerActionType,
  raiseToAmount?: number
): { ok: boolean; error?: string } {
  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Table not found.' };
  if (table.stage === 'waiting' || table.stage === 'showdown' || table.pendingRunout) {
    return { ok: false, error: 'Hand is not accepting actions right now.' };
  }

  const seat = table.seats.find((s) => s.userId === userId && !s.eliminated);
  if (!seat) return { ok: false, error: 'You are not seated at this table.' };
  if (table.currentTurnSeat !== seat.seatIndex) {
    return { ok: false, error: 'It is not your turn.' };
  }
  if (table.variant === 'all_in_fold' && action !== 'fold' && action !== 'all_in') {
    return { ok: false, error: 'All-In or Fold tables only allow All-In or Fold.' };
  }

  const toCall = roundTableVal(table, Math.max(0, table.highestBet - seat.currentBet));

  if (action === 'fold') {
    seat.folded = true;
    seat.hasActedThisStreet = true;
    seat.lastAction = 'Fold';
    pushLog(table, `${seat.username} folded.`);
  } else if (action === 'check') {
    if (toCall > 0) {
      return { ok: false, error: `Cannot check; ${formatTableVal(table, toCall)} required to call.` };
    }
    seat.hasActedThisStreet = true;
    seat.lastAction = 'Check';
    pushLog(table, `${seat.username} checked.`);
  } else if (action === 'call') {
    if (toCall <= 0) {
      seat.hasActedThisStreet = true;
      seat.lastAction = 'Check';
      pushLog(table, `${seat.username} checked.`);
    } else {
      const paid = roundTableVal(table, Math.min(seat.stack, toCall));
      seat.stack = roundTableVal(table, seat.stack - paid);
      seat.currentBet = roundTableVal(table, seat.currentBet + paid);
      seat.totalHandContribution = roundTableVal(table, seat.totalHandContribution + paid);
      table.pot = roundTableVal(table, table.pot + paid);
      seat.hasActedThisStreet = true;
      if (seat.stack <= 0) {
        seat.allIn = true;
        seat.lastAction = `All-In ${formatTableVal(table, seat.currentBet)}`;
        pushLog(table, `${seat.username} called All-In (${formatTableVal(table, paid)}).`);
      } else {
        seat.lastAction = `Call ${formatTableVal(table, paid)}`;
        pushLog(table, `${seat.username} called ${formatTableVal(table, paid)}.`);
      }
    }
  } else if (action === 'all_in') {
    const pushAmt = seat.stack;
    if (pushAmt <= 0) return { ok: false, error: 'No chips remaining.' };
    const newBet = roundTableVal(table, seat.currentBet + pushAmt);
    const prevHighest = table.highestBet;

    seat.stack = 0;
    seat.currentBet = newBet;
    seat.totalHandContribution = roundTableVal(table, seat.totalHandContribution + pushAmt);
    table.pot = roundTableVal(table, table.pot + pushAmt);
    seat.allIn = true;
    seat.hasActedThisStreet = true;
    seat.lastAction = `All-In ${formatTableVal(table, newBet)}`;

    if (newBet > prevHighest) {
      const raiseDelta = roundTableVal(table, newBet - prevHighest);
      table.highestBet = newBet;
      if (raiseDelta >= table.bigBlind) {
        table.minRaiseTo = roundTableVal(table, newBet + raiseDelta);
        for (const other of table.seats) {
          if (other.userId !== seat.userId && !other.folded && !other.allIn && !other.eliminated) {
            other.hasActedThisStreet = false;
          }
        }
      }
    }
    pushLog(table, `${seat.username} moved All-In for ${formatTableVal(table, newBet)}.`);
  } else if (action === 'bet' || action === 'raise') {
    const targetBet = roundTableVal(table, Number(raiseToAmount) || 0);
    const maxPossibleBet = roundTableVal(table, seat.currentBet + seat.stack);
    if (targetBet > maxPossibleBet) {
      return { ok: false, error: 'Raise exceeds your stack.' };
    }
    if (targetBet <= table.highestBet) {
      return { ok: false, error: `Raise must exceed current bet of ${formatTableVal(table, table.highestBet)}.` };
    }
    if (targetBet < table.minRaiseTo && targetBet < maxPossibleBet) {
      return { ok: false, error: `Minimum raise is ${formatTableVal(table, table.minRaiseTo)}.` };
    }

    const added = roundTableVal(table, targetBet - seat.currentBet);
    const raiseDelta = roundTableVal(table, targetBet - table.highestBet);
    seat.stack = roundTableVal(table, seat.stack - added);
    seat.currentBet = targetBet;
    seat.totalHandContribution = roundTableVal(table, seat.totalHandContribution + added);
    table.pot = roundTableVal(table, table.pot + added);
    seat.hasActedThisStreet = true;
    if (seat.stack <= 0) seat.allIn = true;

    table.highestBet = targetBet;
    table.minRaiseTo = roundTableVal(table, targetBet + Math.max(table.bigBlind, raiseDelta));

    for (const other of table.seats) {
      if (other.userId !== seat.userId && !other.folded && !other.allIn && !other.eliminated) {
        other.hasActedThisStreet = false;
      }
    }

    seat.lastAction = seat.allIn
      ? `All-In ${formatTableVal(table, targetBet)}`
      : table.highestBet === added
        ? `Bet ${formatTableVal(table, targetBet)}`
        : `Raise ${formatTableVal(table, targetBet)}`;
    pushLog(table, `${seat.username} ${seat.lastAction.toLowerCase()}.`);
  }

  const remaining = table.seats.filter((s) => !s.eliminated && !s.folded);
  if (remaining.length <= 1) {
    resolveShowdown(table);
    return { ok: true };
  }

  const nextTurn = findNextSeatIndex(
    table.seats.filter((s) => !s.eliminated),
    seat.seatIndex,
    (s) => !s.folded && !s.allIn && (!s.hasActedThisStreet || s.currentBet < table.highestBet)
  );

  if (nextTurn === null) {
    advanceStreetOrShowdown(table);
    return { ok: true };
  }

  table.currentTurnSeat = nextTurn;
  table.turnDeadlineMs = Date.now() + TURN_DURATION_MS;
  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  return { ok: true };
}

function validateUserCanPlayPoker(user: UserRecord): string | null {
  if (user.suspended) return 'Account is suspended.';
  const settings = store.rainConfig.siteSettings;
  if (settings?.maintenanceMode && !user.isAdmin) {
    return settings.maintenanceMessage || 'Platform maintenance is in progress.';
  }
  if (settings?.disabledGames?.includes('poker') && !user.isAdmin) {
    return 'PvP Poker is currently paused by Admin.';
  }
  return null;
}

export async function joinPokerCashTable(
  tableId: string,
  user: UserRecord,
  buyInAmount: number,
  preferredSeat?: number
): Promise<{ ok: boolean; error?: string }> {
  const gateErr = validateUserCanPlayPoker(user);
  if (gateErr) return { ok: false, error: gateErr };

  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Table not found.' };
  if (table.kind !== 'cash') return { ok: false, error: 'Not a cash table.' };

  if (table.seats.some((s) => s.userId === user.id)) {
    return { ok: true };
  }
  if (table.seats.length >= table.maxSeats) {
    return { ok: false, error: 'Table is full.' };
  }

  const buyIn = roundUsdt(Number(buyInAmount) || 0);
  if (buyIn < table.minBuyIn || buyIn > table.maxBuyIn) {
    return {
      ok: false,
      error: `Buy-in must be between $${table.minBuyIn.toFixed(2)} and $${table.maxBuyIn.toFixed(2)} USDT.`,
    };
  }
  if ((user.balances.USDT || 0) + 1e-9 < buyIn) {
    return { ok: false, error: 'Insufficient Main Wallet USDT balance.' };
  }

  const takenSeats = new Set(table.seats.map((s) => s.seatIndex));
  let seatIndex =
    preferredSeat !== undefined &&
    preferredSeat >= 0 &&
    preferredSeat < table.maxSeats &&
    !takenSeats.has(preferredSeat)
      ? preferredSeat
      : -1;

  if (seatIndex === -1) {
    for (let i = 0; i < table.maxSeats; i++) {
      if (!takenSeats.has(i)) {
        seatIndex = i;
        break;
      }
    }
  }
  if (seatIndex === -1) return { ok: false, error: 'No empty seats available.' };

  await applyUserUsdtDelta(user, -buyIn, 'bet', `Poker cash buy-in: ${table.name}`);

  const joiningMidHand = table.stage !== 'waiting' && table.stage !== 'showdown';
  table.seats.push({
    seatIndex,
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    stack: buyIn,
    currentBet: 0,
    totalHandContribution: 0,
    folded: joiningMidHand,
    allIn: false,
    hasActedThisStreet: true,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    holeCards: [],
    lastAction: joiningMidHand ? 'Sitting next hand' : undefined,
  });

  if (!table.registeredUserIds.includes(user.id)) {
    table.registeredUserIds.push(user.id);
  }
  pushLog(table, `${user.username} sat down with $${buyIn.toFixed(2)} USDT.`);

  if (table.stage === 'waiting' && table.seats.filter((s) => s.stack > 0).length >= 2) {
    startPokerHand(table);
  } else {
    persistPokerTables();
    broadcastPokerTableUpdated(table.id);
    broadcastPokerLobby();
  }

  return { ok: true };
}

export async function leavePokerCashTable(
  tableId: string,
  user: UserRecord
): Promise<{ ok: boolean; error?: string }> {
  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Table not found.' };
  if (table.kind !== 'cash') {
    return { ok: false, error: 'Use Unregister before tournament start.' };
  }

  const seat = table.seats.find((s) => s.userId === user.id);
  if (!seat) return { ok: false, error: 'Not seated at this table.' };

  if (table.stage !== 'waiting' && table.stage !== 'showdown' && !seat.folded) {
    if (table.currentTurnSeat === seat.seatIndex) {
      performPokerAction(table.id, user.id, 'fold');
    } else {
      seat.folded = true;
    }
  }

  const cashout = roundUsdt(Math.max(0, seat.stack));
  table.seats = table.seats.filter((s) => s.userId !== user.id);
  table.registeredUserIds = table.registeredUserIds.filter((id) => id !== user.id);

  if (cashout > 0) {
    await applyUserUsdtDelta(user, cashout, 'payout', `Poker cashout: ${table.name}`);
  }
  pushLog(table, `${user.username} cashed out $${cashout.toFixed(2)} USDT.`);

  const activeNonFolded = table.seats.filter((s) => !s.folded && !s.eliminated);
  if (table.stage !== 'waiting' && table.stage !== 'showdown' && activeNonFolded.length === 1) {
    resolveShowdown(table);
    return { ok: true };
  }

  if (table.seats.length < 2 && table.stage !== 'waiting') {
    clearTableTimeout(table.id);
    table.stage = 'waiting';
    table.status = 'open';
    table.currentTurnSeat = null;
    table.turnDeadlineMs = null;
    table.pot = 0;
    table.communityCards = [];
  }

  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  broadcastPokerLobby();
  return { ok: true };
}

export async function registerForPokerTournament(
  tableId: string,
  user: UserRecord,
  passcode?: string
): Promise<{ ok: boolean; error?: string }> {
  const gateErr = validateUserCanPlayPoker(user);
  if (gateErr) return { ok: false, error: gateErr };

  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Tournament not found.' };
  if (table.kind !== 'tournament') return { ok: false, error: 'Not a tournament.' };

  if (table.registeredUserIds.includes(user.id)) {
    return { ok: true };
  }
  if (table.status !== 'open') {
    return { ok: false, error: 'Registration is closed because the tournament has started.' };
  }
  if (table.registeredUserIds.length >= table.maxSeats) {
    return { ok: false, error: 'Tournament is full.' };
  }
  if (table.passcodeHash) {
    const candidate = String(passcode ?? '').trim();
    if (!candidate || !verifyPassword(candidate, table.passcodeHash)) {
      return { ok: false, error: 'Incorrect tournament passcode.' };
    }
  }
  if (table.tournamentBuyIn > 0 && (user.balances.USDT || 0) + 1e-9 < table.tournamentBuyIn) {
    return { ok: false, error: 'Insufficient Main Wallet USDT balance for tournament entry.' };
  }

  const takenSeats = new Set(table.seats.map((s) => s.seatIndex));
  let seatIndex = -1;
  for (let i = 0; i < table.maxSeats; i++) {
    if (!takenSeats.has(i)) {
      seatIndex = i;
      break;
    }
  }
  if (seatIndex === -1) return { ok: false, error: 'No seats available.' };

  if (table.tournamentBuyIn > 0) {
    await applyUserUsdtDelta(
      user,
      -table.tournamentBuyIn,
      'bet',
      `Poker tournament entry: ${table.name}`
    );
    table.prizePool = roundUsdt(table.prizePool + table.tournamentBuyIn);
  }
  table.registeredUserIds.push(user.id);

  table.seats.push({
    seatIndex,
    userId: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    stack: table.startingStack,
    currentBet: 0,
    totalHandContribution: 0,
    folded: false,
    allIn: false,
    hasActedThisStreet: false,
    isDealer: false,
    isSmallBlind: false,
    isBigBlind: false,
    holeCards: [],
  });

  pushLog(table, `${user.username} registered for the tournament.`);

  if (table.registeredUserIds.length >= table.maxSeats) {
    table.status = 'running';
    table.blindLevelStartedAtMs = Date.now();
    pushLog(table, 'Table full — tournament starting automatically!');
    startPokerHand(table);
  } else {
    persistPokerTables();
    broadcastPokerTableUpdated(table.id);
    broadcastPokerLobby();
  }

  return { ok: true };
}

export async function unregisterFromPokerTournament(
  tableId: string,
  user: UserRecord
): Promise<{ ok: boolean; error?: string }> {
  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Tournament not found.' };
  if (table.kind !== 'tournament') return { ok: false, error: 'Not a tournament.' };
  if (table.status !== 'open') {
    return { ok: false, error: 'Cannot unregister once the tournament has started.' };
  }
  if (!table.registeredUserIds.includes(user.id)) {
    return { ok: false, error: 'You are not registered.' };
  }

  if (table.tournamentBuyIn > 0) {
    await applyUserUsdtDelta(
      user,
      table.tournamentBuyIn,
      'payout',
      `Poker tournament unregister refund: ${table.name}`
    );
    table.prizePool = roundUsdt(Math.max(table.guaranteedPrize, table.prizePool - table.tournamentBuyIn));
  }
  table.registeredUserIds = table.registeredUserIds.filter((id) => id !== user.id);
  table.seats = table.seats.filter((s) => s.userId !== user.id);

  pushLog(table, `${user.username} unregistered.`);
  persistPokerTables();
  broadcastPokerTableUpdated(table.id);
  broadcastPokerLobby();
  return { ok: true };
}

export function startPokerTournamentNow(
  tableId: string,
  actor: UserRecord
): { ok: boolean; error?: string } {
  const table = pokerTables.find((t) => t.id === tableId);
  if (!table) return { ok: false, error: 'Tournament not found.' };
  if (table.kind !== 'tournament') return { ok: false, error: 'Not a tournament.' };
  if (table.status !== 'open') return { ok: false, error: 'Tournament already started.' };
  if (!actor.isAdmin && table.createdByUserId !== actor.id) {
    return { ok: false, error: 'Only the tournament host or admin can start early.' };
  }
  if (table.seats.length < 2) {
    return { ok: false, error: 'At least 2 registered players are required to start.' };
  }

  table.status = 'running';
  table.blindLevelStartedAtMs = Date.now();
  pushLog(table, `Tournament started by ${actor.username}!`);
  startPokerHand(table);
  return { ok: true };
}

export async function createPokerTableForUser(input: {
  name: string;
  kind: PokerTableKind;
  variant: PokerTableVariant;
  isOfficial: boolean;
  isPromotional: boolean;
  promoNote?: string;
  createdBy: UserRecord;
  smallBlind: number;
  bigBlind: number;
  minBuyIn?: number;
  maxBuyIn?: number;
  startingStack?: number;
  tournamentBuyIn?: number;
  guaranteedPrize?: number;
  blindIntervalMinutes?: number;
  maxSeats: number;
  passcode?: string;
  hostFundedPrize?: boolean;
}): Promise<{ ok: boolean; table?: InternalPokerTable; error?: string }> {
  if (!input.isOfficial) {
    const gateErr = validateUserCanPlayPoker(input.createdBy);
    if (gateErr) return { ok: false, error: gateErr };
  }

  const name = input.name.trim();
  if (name.length < 3 || name.length > 56) {
    return { ok: false, error: 'Name must be 3–56 characters.' };
  }

  const rawPass = (input.passcode ?? '').trim();
  if (rawPass.length > 0 && (rawPass.length < 3 || rawPass.length > 32)) {
    return { ok: false, error: 'Passcode must be 3–32 characters (or leave blank).' };
  }

  const guaranteed =
    input.kind === 'tournament' ? roundUsdt(Math.max(0, Number(input.guaranteedPrize ?? 0))) : 0;

  if (input.hostFundedPrize && guaranteed > 0) {
    if ((input.createdBy.balances.USDT || 0) + 1e-9 < guaranteed) {
      return {
        ok: false,
        error: `Insufficient Main Wallet balance ($${(input.createdBy.balances.USDT || 0).toFixed(2)} USDT) to fund a $${guaranteed.toFixed(2)} USDT prize pot.`,
      };
    }
    await applyUserUsdtDelta(
      input.createdBy,
      -guaranteed,
      'bet',
      `Hosted freeroll prize pot escrow: ${name}`
    );
  }

  const sb =
    input.kind === 'cash'
      ? roundUsdt(Math.max(0.05, Number(input.smallBlind) || 0.25))
      : Math.max(5, Math.floor(Number(input.smallBlind) || 25));
  const bb =
    input.kind === 'cash'
      ? roundUsdt(Math.max(sb * 2, Number(input.bigBlind) || sb * 2))
      : Math.max(sb * 2, Math.floor(Number(input.bigBlind) || sb * 2));
  const maxSeats = Math.min(9, Math.max(2, Math.floor(Number(input.maxSeats) || 6)));
  const passcodeHash = rawPass ? hashPassword(rawPass) : undefined;

  const newTable: InternalPokerTable = {
    id: uid('pkr'),
    name,
    kind: input.kind,
    variant: input.variant,
    isOfficial: input.isOfficial,
    isPromotional: input.isPromotional,
    promoNote: input.promoNote?.trim() || undefined,
    shareCode: makeShareCode(),
    createdByUserId: input.createdBy.id,
    createdByUsername: input.createdBy.username,
    smallBlind: sb,
    bigBlind: bb,
    minBuyIn: input.kind === 'cash' ? roundUsdt(Math.max(bb * 10, Number(input.minBuyIn ?? bb * 20))) : 0,
    maxBuyIn: input.kind === 'cash' ? roundUsdt(Math.max(bb * 40, Number(input.maxBuyIn ?? bb * 100))) : 0,
    startingStack: input.kind === 'tournament' ? Math.max(500, Math.floor(Number(input.startingStack ?? 3000))) : 0,
    tournamentBuyIn:
      input.kind === 'tournament' ? roundUsdt(Math.max(0, Number(input.tournamentBuyIn ?? 0))) : 0,
    guaranteedPrize: guaranteed,
    prizePool: guaranteed,
    blindIntervalMinutes:
      input.kind === 'tournament' ? Math.max(1, Math.floor(Number(input.blindIntervalMinutes ?? 5))) : 0,
    blindLevel: 1,
    maxSeats,
    seatedCount: 0,
    registeredCount: 0,
    isPasscodeProtected: Boolean(passcodeHash),
    hostFundedPrize: Boolean(input.hostFundedPrize && guaranteed > 0),
    status: 'open',
    stage: 'waiting',
    pot: 0,
    createdAt: new Date().toISOString(),
    seats: [],
    communityCards: [],
    currentTurnSeat: null,
    turnDeadlineMs: null,
    minRaiseTo: roundTableVal(
      { kind: input.kind } as InternalPokerTable,
      bb * 2
    ),
    highestBet: 0,
    handNumber: 0,
    actionLog: [
      `${name} opened by ${input.createdBy.username}${
        input.hostFundedPrize && guaranteed > 0 ? ` (Host-Funded $${guaranteed.toFixed(2)} Prize)` : ''
      }${passcodeHash ? ' (Passcode Protected)' : ''}.`,
    ],
    registeredUserIds: [],
    deck: [],
    dealerSeatIndex: 0,
    blindLevelStartedAtMs: null,
    pendingRunout: false,
    passcodeHash,
  };

  pokerTables.unshift(newTable);
  persistPokerTables();
  broadcastPokerLobby();
  return { ok: true, table: newTable };
}

export async function adminDeletePokerTable(tableId: string): Promise<{ ok: boolean; error?: string }> {
  const idx = pokerTables.findIndex((t) => t.id === tableId);
  if (idx === -1) return { ok: false, error: 'Poker table not found.' };

  const table = pokerTables[idx];
  clearTableTimeout(table.id);

  for (const seat of table.seats) {
    const player = store.users[seat.userId];
    if (!player) continue;
    if (table.kind === 'cash' && seat.stack > 0) {
      await applyUserUsdtDelta(player, seat.stack, 'payout', `Admin closed poker table refund: ${table.name}`);
    } else if (table.kind === 'tournament' && table.status === 'open' && table.tournamentBuyIn > 0) {
      await applyUserUsdtDelta(
        player,
        table.tournamentBuyIn,
        'payout',
        `Admin closed tournament refund: ${table.name}`
      );
    }
  }

  if (
    table.kind === 'tournament' &&
    table.status === 'open' &&
    table.hostFundedPrize &&
    table.guaranteedPrize > 0
  ) {
    const host = store.users[table.createdByUserId];
    if (host) {
      await applyUserUsdtDelta(
        host,
        table.guaranteedPrize,
        'payout',
        `Host-funded freeroll prize refund: ${table.name}`
      );
    }
  }

  pokerTables.splice(idx, 1);
  persistPokerTables();
  broadcastPokerLobby();
  return { ok: true };
}

export function startPokerTurnWatchdog(): void {
  if (watchdogStarted) return;
  watchdogStarted = true;
  setInterval(() => {
    const now = Date.now();
    for (const table of pokerTables) {
      if (
        table.status === 'running' &&
        table.stage !== 'waiting' &&
        table.stage !== 'showdown' &&
        !table.pendingRunout &&
        table.currentTurnSeat !== null &&
        table.turnDeadlineMs !== null &&
        now >= table.turnDeadlineMs
      ) {
        const seat = table.seats.find((s) => s.seatIndex === table.currentTurnSeat);
        if (!seat) continue;
        const canCheck = table.variant !== 'all_in_fold' && seat.currentBet >= table.highestBet;
        performPokerAction(table.id, seat.userId, canCheck ? 'check' : 'fold');
      }
    }
  }, 1000);
}
