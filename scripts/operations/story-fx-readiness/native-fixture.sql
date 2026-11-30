create role anon;
create role authenticated;
create role service_role bypassrls;
create schema private;
create table public.game_sessions (id uuid primary key, status text not null, lifecycle_state text not null);
create table public.storyline_events (id uuid primary key);
create table public.story_event_resolutions (
  id uuid primary key default gen_random_uuid(), game_session_id uuid not null,
  storyline_event_id uuid not null, resolved_at timestamptz not null,
  resolved_market_tick integer, status text not null, result_payload jsonb,
  constraint story_event_resolutions_scope_unique unique (game_session_id, storyline_event_id)
);
create table public.currencies (code text primary key, status text not null, currency_kind text not null);
create table private.fx_runtime_state (
  game_session_id uuid primary key references public.game_sessions, cutover_status text not null,
  blocked_reason text, current_fixing_id uuid
);
insert into public.currencies values ('NRC','active','national'), ('ECO','active','anchor'), ('ELS','disabled','national');
