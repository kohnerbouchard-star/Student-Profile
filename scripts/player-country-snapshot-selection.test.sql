-- Run with psql -X -v ON_ERROR_STOP=1 on a disposable, migrated database.
begin;

insert into public.staff_users (id, supabase_auth_user_id, email, display_name)
values (
  '7a010000-0000-4000-8000-000000000001',
  '7a010000-0000-4000-8000-000000000002',
  'country-snapshot-regression@example.test',
  'Country Snapshot Regression'
);

insert into public.game_sessions (id, owner_staff_user_id, name)
values
  ('7a010000-0000-4000-8000-000000000010', '7a010000-0000-4000-8000-000000000001', 'Country snapshot target'),
  ('7a010000-0000-4000-8000-000000000011', '7a010000-0000-4000-8000-000000000001', 'Country snapshot other game');

insert into public.country_profiles (id, country_code, country_name, capital_name, status)
select
  ('7a020000-0000-4000-8000-' || lpad(country_number::text, 12, '0'))::uuid,
  'AUDIT_COUNTRY_' || country_number,
  'Audit Country ' || country_number,
  'Audit Capital ' || country_number,
  case when country_number = 0 then 'disabled' else 'active' end
from generate_series(0, 53) as countries(country_number);

-- The old 500-row cap exhausts its budget well before Country 10.
insert into public.country_economic_snapshots (
  game_session_id, country_profile_id, snapshot_sequence, effective_at, difficulty_preset
)
select
  '7a010000-0000-4000-8000-000000000010',
  ('7a020000-0000-4000-8000-' || lpad(country_number::text, 12, '0'))::uuid,
  snapshot_sequence,
  '2026-12-08 00:00:00+00'::timestamptz - make_interval(hours => histories + 1 - snapshot_sequence),
  'custom'
from (values (1, 180), (2, 130), (3, 100), (4, 60), (5, 55), (6, 40), (7, 25), (8, 20), (9, 10), (10, 5)) as countries(country_number, histories)
cross join lateral generate_series(1, histories) as history(snapshot_sequence);

insert into public.country_economic_snapshots (
  game_session_id, country_profile_id, snapshot_sequence, effective_at, difficulty_preset, inflation_rate
)
values
  -- A disabled profile has eligible history and sorts before the active profiles.
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000000', 1, '2026-12-07 23:00:00+00', 'custom', 0.01),
  -- The cutoff is inclusive and sequence breaks equal-time ties.
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000001', 181, '2026-12-08 00:00:00+00', 'custom', 0.03),
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000001', 182, '2026-12-08 00:00:00+00', 'custom', 0.04),
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000001', 183, '2026-12-07 23:30:00+00', 'custom', 0.05),
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000001', 184, '2026-12-08 00:01:00+00', 'custom', 0.06),
  -- Another active profile has only a future snapshot in the target game.
  ('7a010000-0000-4000-8000-000000000010', '7a020000-0000-4000-8000-000000000011', 1, '2026-12-08 00:01:00+00', 'custom', 0.07);

-- The second game has 53 eligible active profiles, including 43 absent from
-- the target game at its as-of time. Its newer rows must stay game-scoped.
insert into public.country_economic_snapshots (
  game_session_id, country_profile_id, snapshot_sequence, effective_at, difficulty_preset, inflation_rate
)
select
  '7a010000-0000-4000-8000-000000000011',
  ('7a020000-0000-4000-8000-' || lpad(country_number::text, 12, '0'))::uuid,
  999,
  '2026-12-08 00:00:00+00',
  'custom',
  0.20
from generate_series(0, 53) as countries(country_number);

do $privileges$
declare
  signature constant regprocedure := 'public.list_latest_player_country_state_snapshots_v1(uuid,timestamptz)';
begin
  if has_function_privilege('anon', signature, 'EXECUTE')
    or has_function_privilege('authenticated', signature, 'EXECUTE')
    or not has_function_privilege('service_role', signature, 'EXECUTE') then
    raise exception 'Expected server-only snapshot selection';
  end if;
end $privileges$;

set local role service_role;

do $selection$
declare
  target_game constant uuid := '7a010000-0000-4000-8000-000000000010';
  other_game constant uuid := '7a010000-0000-4000-8000-000000000011';
  cutoff constant timestamptz := '2026-12-08 00:00:00+00';
  expected_profiles uuid[];
  chosen_profiles uuid[];
  chosen_sequences integer[];
  scope_matches boolean;
  tie_winner record;
begin
  select array_agg(
    ('7a020000-0000-4000-8000-' || lpad(country_number::text, 12, '0'))::uuid
    order by country_number
  ) into expected_profiles
  from generate_series(1, 10) as countries(country_number);

  select
    array_agg(country_profile_id order by ordinality),
    array_agg(snapshot_sequence order by ordinality),
    bool_and(game_session_id = target_game and effective_at <= cutoff)
  into chosen_profiles, chosen_sequences, scope_matches
  from public.list_latest_player_country_state_snapshots_v1(target_game, cutoff) with ordinality;

  if chosen_profiles is distinct from expected_profiles
    or chosen_sequences is distinct from array[182, 130, 100, 60, 55, 40, 25, 20, 10, 5]
    or scope_matches is distinct from true then
    raise exception 'Wrong latest snapshots for skewed history: profiles %, sequences %, scope %',
      chosen_profiles, chosen_sequences, scope_matches;
  end if;

  select effective_at, inflation_rate into strict tie_winner
  from public.list_latest_player_country_state_snapshots_v1(target_game, cutoff)
  where country_profile_id = expected_profiles[1];

  if tie_winner.effective_at is distinct from cutoff or tie_winner.inflation_rate is distinct from 0.04 then
    raise exception 'Expected the same-time sequence winner at the inclusive cutoff';
  end if;

  if exists (
    select from public.list_latest_player_country_state_snapshots_v1(target_game, cutoff - interval '10 days')
  ) or exists (
    select from public.list_latest_player_country_state_snapshots_v1(
      '7a010000-0000-4000-8000-000000000012', cutoff
    )
  ) then
    raise exception 'Expected an empty result for a game or cutoff without snapshots';
  end if;

  select array_agg(
    ('7a020000-0000-4000-8000-' || lpad(country_number::text, 12, '0'))::uuid
    order by country_number
  ) into expected_profiles
  from generate_series(1, 51) as countries(country_number);

  select
    array_agg(country_profile_id order by ordinality),
    bool_and(game_session_id = other_game and snapshot_sequence = 999)
  into chosen_profiles, scope_matches
  from public.list_latest_player_country_state_snapshots_v1(other_game, cutoff) with ordinality;

  if chosen_profiles is distinct from expected_profiles or scope_matches is distinct from true then
    raise exception 'Expected the ordered 51-row sentinel after filtering eligible active countries';
  end if;
end $selection$;

rollback;
select 'PLAYER_COUNTRY_SNAPSHOT_SELECTION_PASSED';
