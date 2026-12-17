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
  v_new text := $new$    declare
      v_authored_item_ids jsonb;
    begin
      -- The selected release may be a prior class whose clone lost the ID.
      -- Recover it from an activated authored copy of the exact same pack.
      select coalesce(jsonb_object_agg(identity.stable_key, identity.stable_ids), '{}'::jsonb)
      into v_authored_item_ids
      from (
        select selected_member.stable_key, array_agg(distinct authored_item.source_item_stable_id) as stable_ids
        from public.seed_content_release_members as selected_member
        join public.store_items as selected_item
          on selected_item.game_session_id = v_source_release.game_session_id
         and selected_item.id = selected_member.record_id
        join public.seed_content_releases as authored_release
          on authored_release.pack_id = v_source_release.pack_id
         and authored_release.version = v_source_release.version
         and authored_release.pack_sha256 = v_source_release.pack_sha256
         and authored_release.target_environment = v_source_release.target_environment
         and authored_release.status = 'applied_active'
         and authored_release.activation_requested
         and authored_release.authorization_id <> 'automatic-game-provisioning-v1'
        join public.seed_content_release_members as authored_member
          on authored_member.release_id = authored_release.id
         and authored_member.object_type = 'store_item'
         and authored_member.stable_key = selected_member.stable_key
        join public.store_items as authored_item
          on authored_item.game_session_id = authored_release.game_session_id
         and authored_item.id = authored_member.record_id
         and authored_item.item_key = selected_item.item_key
        join public.game_items as authored_asset
          on authored_asset.game_session_id = authored_item.game_session_id
         and authored_asset.id = authored_item.game_item_id
         and authored_asset.canonical_key = split_part(authored_item.source_item_stable_id, '.', 2)
        where selected_member.release_id = v_source_release.id
          and selected_member.object_type = 'store_item'
          and authored_item.source_item_stable_id ~ '^item[.][a-z0-9_-]+[.]v[0-9]+$'
        group by selected_member.stable_key
      ) as identity;

      if exists (
        select from jsonb_each(v_authored_item_ids) as identity
        where jsonb_array_length(identity.value) <> 1
      ) then
        raise exception 'GAME_PROVISIONING_STORE_IDENTITY_AUTHORITY_CONFLICT' using errcode = 'P0001';
      end if;

      -- Seller-offer creation must use the same item that pack activation updates.
      insert into public.game_items (
        game_session_id, canonical_key, source_kind, name, description,
        item_class, subtype, stackable, serialized, transferable, status, metadata
      )
      select distinct on (identity.canonical_key)
        v_game.id, identity.canonical_key, 'store_created',
        source_item.name, source_item.description, 'legacy', 'store_item',
        true, false, true, 'active',
        jsonb_build_object(
          'currencyCode', source_item.currency_code, 'source', 'store_items',
          'canonicalIdentityPendingPhysicalPack', true,
          'sourceItemStableId', identity.stable_id
        )
      from public.seed_content_release_members as member_row
      join public.store_items as source_item
        on source_item.id = member_row.record_id
       and source_item.game_session_id = v_source_release.game_session_id
      cross join lateral (
        select v_authored_item_ids -> member_row.stable_key ->> 0 as stable_id,
          split_part(v_authored_item_ids -> member_row.stable_key ->> 0, '.', 2) as canonical_key
      ) as identity
      where member_row.release_id = v_source_release.id
        and member_row.object_type = 'store_item'
        and identity.stable_id is not null
      order by identity.canonical_key, member_row.stable_key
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
        v_authored_item_ids -> member_row.stable_key ->> 0
      from public.seed_content_release_members as member_row
      join public.store_items as source_item
        on source_item.id = member_row.record_id
       and source_item.game_session_id = v_source_release.game_session_id
      where member_row.release_id = v_source_release.id
        and member_row.object_type = 'store_item';
    end;$new$;
begin
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) <> length(v_old) then
    raise exception 'GAME_PROVISIONING_STORE_CLONE_PATTERN_MISMATCH';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$patch$;

commit;
