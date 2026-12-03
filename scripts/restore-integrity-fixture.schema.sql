-- Synthetic column projection for restore-query verification only.
-- No hosted catalog, application rows, extensions or migration replay.
create schema supabase_migrations;
create schema economy_private;
create table supabase_migrations.schema_migrations (version text primary key);
create table economy_private.fixture_marker (id integer);
create table public.game_sessions (id uuid primary key);
create table public.players (id uuid primary key, game_session_id uuid not null);
create table public.ledger_entries (id uuid primary key, game_session_id uuid not null, player_id uuid);
create table public.account_balances (id uuid primary key, game_session_id uuid not null, player_id uuid not null);
create table public.inventory_holdings (id uuid primary key, game_session_id uuid not null, player_id uuid not null);
create table public.player_contract_progress (id uuid primary key, game_session_id uuid not null, player_id uuid not null);
create table public.stock_holdings (id uuid primary key, game_session_id uuid not null, player_id uuid not null);
create table public.stock_orders (id uuid primary key, game_session_id uuid not null, player_id uuid not null);
create table public.notifications (id uuid primary key, game_session_id uuid not null);
create table public.fixture_sentinel (id integer);
create role fixture_reader nologin;
grant usage on schema public, supabase_migrations, economy_private to fixture_reader;
grant select on all tables in schema public, supabase_migrations, economy_private to fixture_reader;
