import type { Pool } from 'pg';
import { getPostgresPool, isPostgresConfigured } from './index.ts';

export const POSTGRES_BOOTSTRAP_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" text PRIMARY KEY NOT NULL,
    "firebase_uid" text UNIQUE,
    "username" text NOT NULL,
    "username_lower" text NOT NULL UNIQUE,
    "email" text NOT NULL,
    "email_lower" text NOT NULL UNIQUE,
    "avatar_url" text,
    "auth_method" text NOT NULL DEFAULT 'local',
    "password_hash" text,
    "browser_restore_hash" text,
    "is_admin" boolean NOT NULL DEFAULT false,
    "suspended" boolean NOT NULL DEFAULT false,
    "suspension_reason" text,
    "balance_usdt" double precision NOT NULL DEFAULT 0,
    "rain_balance_usdt" double precision NOT NULL DEFAULT 0,
    "bonus_balance_usdt" double precision NOT NULL DEFAULT 0,
    "erc20_address" text NOT NULL,
    "bep20_address" text NOT NULL,
    "total_deposited_usd" double precision NOT NULL DEFAULT 0,
    "has_deposited" boolean NOT NULL DEFAULT false,
    "deposit_wager_remaining_usd" double precision NOT NULL DEFAULT 0,
    "rain_wager_remaining_usd" double precision NOT NULL DEFAULT 0,
    "rain_wager_target_usd" double precision NOT NULL DEFAULT 0,
    "bonus_wager_remaining_usd" double precision NOT NULL DEFAULT 0,
    "bonus_wager_target_usd" double precision NOT NULL DEFAULT 0,
    "wager_completed_usd" double precision NOT NULL DEFAULT 0,
    "rain_bypass_requirements" boolean NOT NULL DEFAULT false,
    "wager_ledger" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "wager_milestones" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "kyc" jsonb NOT NULL,
    "two_factor" jsonb NOT NULL,
    "fairness" jsonb NOT NULL,
    "active_mines" jsonb,
    "active_tower" jsonb,
    "active_blackjack" jsonb,
    "theme" text NOT NULL DEFAULT 'dark',
    "email_promos_enabled" boolean NOT NULL DEFAULT true,
    "created_at_ms" bigint NOT NULL,
    "last_active_at_ms" bigint NOT NULL,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "sessions" (
    "id" text PRIMARY KEY NOT NULL,
    "token_hash" text NOT NULL UNIQUE,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "email" text NOT NULL,
    "auth_method" text NOT NULL DEFAULT 'local',
    "is_admin" boolean NOT NULL DEFAULT false,
    "stage" text NOT NULL DEFAULT 'full',
    "expires_at_ms" bigint NOT NULL,
    "last_seen_at_ms" bigint NOT NULL,
    "created_at" timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "transactions" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "type" text NOT NULL,
    "currency" text NOT NULL DEFAULT 'USDT',
    "network" text,
    "wallet_type" text,
    "amount" double precision NOT NULL,
    "usd_value" double precision NOT NULL,
    "details" text NOT NULL,
    "status" text,
    "address" text,
    "tx_hash" text,
    "reviewed_at_ms" bigint,
    "reviewed_by" text,
    "admin_note" text,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "bets" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "username" text NOT NULL,
    "avatar_url" text,
    "game" text NOT NULL,
    "currency" text NOT NULL DEFAULT 'USDT',
    "wallet_type" text NOT NULL DEFAULT 'main',
    "bet_amount" double precision NOT NULL,
    "bet_usd" double precision NOT NULL,
    "multiplier" double precision NOT NULL,
    "payout_amount" double precision NOT NULL,
    "payout_usd" double precision NOT NULL,
    "profit_amount" double precision NOT NULL,
    "won" boolean NOT NULL,
    "qualifies_for_wager" boolean,
    "wager_credited_usd" double precision,
    "summary" text NOT NULL,
    "server_seed_hash" text NOT NULL,
    "server_seed_revealed" text,
    "client_seed" text NOT NULL,
    "nonce" integer NOT NULL,
    "game_data" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "chat_messages" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "username" text NOT NULL,
    "avatar_url" text,
    "is_admin" boolean NOT NULL DEFAULT false,
    "type" text NOT NULL,
    "text" text NOT NULL,
    "meta" jsonb,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "support_messages" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "username" text NOT NULL,
    "avatar_url" text,
    "sender_role" text NOT NULL,
    "sender_name" text NOT NULL,
    "text" text NOT NULL,
    "read_by_admin" boolean NOT NULL DEFAULT false,
    "read_by_user" boolean NOT NULL DEFAULT false,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "bots" (
    "id" text PRIMARY KEY NOT NULL,
    "username" text NOT NULL,
    "avatar_url" text,
    "rain_amount_usd" double precision NOT NULL DEFAULT 0,
    "chat_enabled" boolean NOT NULL DEFAULT true,
    "rain_enabled" boolean NOT NULL DEFAULT true,
    "custom_phrases" jsonb,
    "last_chatted_at_ms" bigint,
    "last_claimed_round_id" text,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "promo_banners" (
    "id" text PRIMARY KEY NOT NULL,
    "enabled" boolean NOT NULL DEFAULT true,
    "badge" text NOT NULL,
    "title" text NOT NULL,
    "subtitle" text NOT NULL,
    "cta_text" text NOT NULL,
    "cta_target" text NOT NULL,
    "accent_color" text NOT NULL,
    "created_at_ms" bigint NOT NULL,
    "updated_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "deposit_currencies" (
    "id" text PRIMARY KEY NOT NULL,
    "symbol" text NOT NULL,
    "name" text NOT NULL,
    "network" text NOT NULL,
    "address" text NOT NULL,
    "usd_rate" double precision NOT NULL DEFAULT 1,
    "min_deposit_usd" double precision NOT NULL DEFAULT 1,
    "enabled" boolean NOT NULL DEFAULT true,
    "is_default" boolean NOT NULL DEFAULT false,
    "created_at_ms" bigint NOT NULL,
    "updated_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "cash_codes" (
    "id" text PRIMARY KEY NOT NULL,
    "code" text NOT NULL UNIQUE,
    "amount_usdt" double precision NOT NULL,
    "max_uses" integer NOT NULL,
    "wager_multiplier" double precision NOT NULL DEFAULT 0,
    "note" text,
    "enabled" boolean NOT NULL DEFAULT true,
    "expires_at_ms" bigint,
    "claims" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "created_at_ms" bigint NOT NULL,
    "updated_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "coin_drops" (
    "id" text PRIMARY KEY NOT NULL,
    "data" jsonb NOT NULL,
    "started_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "trivia_drops" (
    "id" text PRIMARY KEY NOT NULL,
    "data" jsonb NOT NULL,
    "started_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "wager_races" (
    "id" text PRIMARY KEY NOT NULL,
    "data" jsonb NOT NULL,
    "started_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "rain_rounds" (
    "round_id" text PRIMARY KEY NOT NULL,
    "rain_type" text NOT NULL DEFAULT 'balance',
    "status" text NOT NULL,
    "data" jsonb NOT NULL,
    "started_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "admin_logs" (
    "id" text PRIMARY KEY NOT NULL,
    "admin_email" text NOT NULL,
    "action" text NOT NULL,
    "target_user_id" text,
    "target_username" text,
    "reason" text NOT NULL,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "kyc_document_hashes" (
    "doc_hash" text PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "platform_state" (
    "key" text PRIMARY KEY NOT NULL,
    "rain_config" jsonb NOT NULL,
    "next_rain_at_ms" bigint NOT NULL,
    "next_wager_rain_at_ms" bigint NOT NULL,
    "pinned_chat_message_id" text,
    "flags" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "updated_at" timestamp NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "email_logs" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" text,
    "recipient_email" text NOT NULL,
    "category" text NOT NULL,
    "subject" text NOT NULL,
    "status" text NOT NULL,
    "provider" text NOT NULL,
    "error_message" text,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "ludo_matches" (
    "id" text PRIMARY KEY NOT NULL,
    "status" text NOT NULL,
    "mode" text NOT NULL,
    "data" jsonb NOT NULL,
    "updated_at_ms" bigint NOT NULL,
    "created_at_ms" bigint NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_sessions_user_id" ON "sessions" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_transactions_user_created" ON "transactions" ("user_id", "created_at_ms" DESC)`,
  `CREATE INDEX IF NOT EXISTS "idx_bets_created" ON "bets" ("created_at_ms" DESC)`,
  `CREATE INDEX IF NOT EXISTS "idx_ludo_matches_status_updated" ON "ludo_matches" ("status", "updated_at_ms" DESC)`,
];

let schemaReady = false;
let schemaPromise: Promise<void> | null = null;

export function resetEnsureSchemaForTests(): void {
  schemaReady = false;
  schemaPromise = null;
}

export async function ensurePostgresTables(customPool?: Pool | null): Promise<void> {
  if (!customPool && !isPostgresConfigured()) {
    return;
  }
  if (schemaReady && !customPool) {
    return;
  }
  if (!customPool && schemaPromise) {
    return await schemaPromise;
  }

  const targetPool = customPool ?? getPostgresPool();
  if (!targetPool) {
    return;
  }

  const run = async () => {
    for (const stmt of POSTGRES_BOOTSTRAP_STATEMENTS) {
      await targetPool.query(stmt);
    }
    if (!customPool) {
      schemaReady = true;
    }
  };

  if (customPool) {
    await run();
    return;
  }

  schemaPromise = run().catch((err) => {
    schemaPromise = null;
    schemaReady = false;
    throw err;
  });
  await schemaPromise;
}
