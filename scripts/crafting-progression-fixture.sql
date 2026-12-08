-- Shared synthetic setup for the Crafting progression database regressions.
create function pg_temp.seed_crafting_progression_fixture()
returns void
language plpgsql
as $fixture$
declare
  staff_id constant uuid := '7b010000-0000-4000-8000-000000000001';
  game_id constant uuid := '7b010000-0000-4000-8000-000000000010';
  other_game_id constant uuid := '7b010000-0000-4000-8000-000000000011';
  fixture_player_id constant uuid := '7b010000-0000-4000-8000-000000000020';
  other_player_id constant uuid := '7b010000-0000-4000-8000-000000000021';
  pack_id constant uuid := '7b010000-0000-4000-8000-000000000030';
  recipe_id constant uuid := '7b010000-0000-4000-8000-000000000031';
  account_id uuid;
  ingredient_id uuid;
  result_item_id uuid;
begin
  insert into public.staff_users (id, supabase_auth_user_id, email, display_name)
  values (staff_id, '7b010000-0000-4000-8000-000000000002', 'crafting-progression@example.test', 'Crafting Fixture');
  insert into public.game_sessions (id, owner_staff_user_id, name, lifecycle_state, status) values
    (game_id, staff_id, 'Crafting progression target', 'active', 'active'),
    (other_game_id, staff_id, 'Crafting progression scope control', 'active', 'active');
  insert into public.game_settings (game_session_id, difficulty_preset, stock_market_window)
  values (game_id, 'easy', '{"timezone":"UTC"}');
  insert into public.players (id, game_session_id, display_name, roster_label, status) values
    (fixture_player_id, game_id, 'Crafting Player', 'CRAFT-01', 'active'),
    (other_player_id, game_id, 'Other Player', 'CRAFT-02', 'active');

  -- Synthetic content follows the normal active, default-unlocked Crafting
  -- fixture. The test uses the same start, inventory and claim authorities.
  insert into public.physical_economy_content_packs (
    id, pack_key, schema_version, content_version, content_digest, source_commit, status
  ) values (pack_id, 'audit.crafting-progression.v1', 'fixture.v1', '1', repeat('0', 64), repeat('0', 40), 'active');
  insert into public.game_session_physical_economy_packs (game_session_id, pack_id, status)
  values (game_id, pack_id, 'active');
  insert into public.physical_economy_recipe_definitions (
    id, pack_id, recipe_key, name, category, tier, workshop_tier, base_duration_seconds, difficulty_profile, status
  ) values (recipe_id, pack_id, 'recipe.audit-workshop-progression.v1', 'Crafting regression recipe', 'crafting', 1, 1, 10, 'standard', 'active');
  insert into public.game_session_recipe_availability (game_session_id, recipe_id, enabled, unlocked_by_default)
  values (game_id, recipe_id, true, true);
  insert into public.physical_economy_recipe_inputs (recipe_id, line_key, item_key, base_quantity, scaling_class)
  values (recipe_id, 'input', 'audit-crafting-ingredient', 2, 'fixed');
  insert into public.physical_economy_recipe_outputs (recipe_id, line_key, item_key, quantity, output_kind)
  values (recipe_id, 'output', 'audit-crafting-result', 3, 'stackable');
  insert into public.game_items (game_session_id, canonical_key, source_kind, name, item_class)
  values (game_id, 'audit-crafting-ingredient', 'admin_created', 'Crafting fixture ingredient', 'material') returning id into ingredient_id;
  insert into public.game_items (game_session_id, canonical_key, source_kind, name, item_class)
  values (game_id, 'audit-crafting-result', 'admin_created', 'Crafting fixture output', 'component') returning id into result_item_id;

  account_id := economy_private.ensure_player_inventory_account_v2(game_id, fixture_player_id);
  perform economy_private.post_inventory_transaction_v2(
    game_id, 'grant', 'admin', 'crafting_progression_fixture', null, 'crafting-progression-fixture-input', '{}',
    jsonb_build_array(jsonb_build_object(
      'inventoryAccountId', account_id, 'gameItemId', ingredient_id, 'playerId', fixture_player_id,
      'quantityDelta', 30, 'unitCost', 5, 'currencyCode', 'ECO'
    ))
  );
end;
$fixture$;
