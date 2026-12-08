begin;

-- Update just the Store clone block without replacing later provisioning fixes.
do $patch$
declare
  v_definition text := pg_get_functiondef(
    'public.create_provisioned_game_v1(uuid,text,jsonb,text,text)'::regprocedure
  );
  v_old text := $old$    insert into public.store_items (
      id, game_session_id, item_key, name, description, category, price,
      currency_code, stock_quantity, status, visibility, sort_order
    )
    select
      public.seed_content_stable_uuid_v1(
        'econovaria-seed|store-item|' || v_game.id::text || '|' || lower(member_row.stable_key)
      ),
      v_game.id,
      source_item.item_key,
      source_item.name,
      source_item.description,
      source_item.category,
      source_item.price,
      source_item.currency_code,
      source_item.stock_quantity,
      'active',
      'visible',
      source_item.sort_order
    from public.seed_content_release_members as member_row
    join public.store_items as source_item
      on source_item.id = member_row.record_id
     and source_item.game_session_id = v_source_release.game_session_id
    where member_row.release_id = v_source_release.id
      and member_row.object_type = 'store_item';$old$;
  v_new text := $new$    -- Reserve only authored physical keys from the verified source release before
    -- Store creates seller offers. Pack activation upgrades the same item row.
    insert into public.game_items (
      game_session_id, canonical_key, source_kind, name, description,
      item_class, subtype, stackable, serialized, transferable, status, metadata
    )
    select distinct on (source_asset.canonical_key)
      v_game.id, source_asset.canonical_key, 'store_created',
      source_item.name, source_item.description, 'legacy', 'store_item',
      true, false, true, 'active',
      jsonb_build_object(
        'currencyCode', source_item.currency_code, 'source', 'store_items',
        'canonicalIdentityPendingPhysicalPack', true,
        'sourceItemStableId', source_item.source_item_stable_id
      )
    from public.seed_content_release_members as member_row
    join public.store_items as source_item
      on source_item.id = member_row.record_id
     and source_item.game_session_id = v_source_release.game_session_id
    join public.game_items as source_asset
      on source_asset.id = source_item.game_item_id
     and source_asset.game_session_id = source_item.game_session_id
    where member_row.release_id = v_source_release.id
      and member_row.object_type = 'store_item'
      and source_item.source_item_stable_id ~ '^item[.][a-z0-9_-]+[.]v[0-9]+$'
      and source_asset.canonical_key = split_part(source_item.source_item_stable_id, '.', 2)
    order by source_asset.canonical_key, member_row.stable_key
    on conflict (game_session_id, canonical_key) do nothing;

    insert into public.store_items (
      id, game_session_id, item_key, name, description, category, price,
      currency_code, stock_quantity, status, visibility, sort_order, source_item_stable_id
    )
    select
      public.seed_content_stable_uuid_v1(
        'econovaria-seed|store-item|' || v_game.id::text || '|' || lower(member_row.stable_key)
      ),
      v_game.id,
      source_item.item_key,
      source_item.name,
      source_item.description,
      source_item.category,
      source_item.price,
      source_item.currency_code,
      source_item.stock_quantity,
      'active',
      'visible',
      source_item.sort_order,
      source_item.source_item_stable_id
    from public.seed_content_release_members as member_row
    join public.store_items as source_item
      on source_item.id = member_row.record_id
     and source_item.game_session_id = v_source_release.game_session_id
    where member_row.release_id = v_source_release.id
      and member_row.object_type = 'store_item';$new$;
begin
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) <> length(v_old) then
    raise exception 'GAME_PROVISIONING_STORE_CLONE_PATTERN_MISMATCH';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$patch$;

commit;
