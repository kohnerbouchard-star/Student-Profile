select jsonb_build_object(
  'primary_database', current_database() = 'postgres' and not pg_is_in_recovery(),
  'exact_upstream_migrations', not exists (
    select 1
    from (values
      ('20261208220400', 'gate_direct_messaging_on_player_friendship',
        '7a6b6da48986efcfbd2f264aa627c186f63e53ff3828e9bb0376a5094fcbc783'),
      ('20261208220500', 'qualify_friendship_game_cleanup',
        'a97498fdaada4449037cca73197628ecff85b88d285320fb441b1cc221e739b4')
    ) expected(version,name,sha256)
    left join supabase_migrations.schema_migrations ledger using(version)
    where ledger.name is distinct from expected.name
      or cardinality(ledger.statements) is distinct from 1
      or encode(sha256(convert_to(ledger.statements[1],'UTF8')),'hex') is distinct from expected.sha256
  ),
  'friendship_table_rls', exists (
    select 1
    from pg_class t
    where t.oid = to_regclass('public.message_player_friendships')
      and t.relrowsecurity
      and not has_table_privilege('anon',t.oid,'SELECT, INSERT, UPDATE, DELETE')
      and not has_table_privilege('authenticated',t.oid,'SELECT, INSERT, UPDATE, DELETE')
  ),
  'friendship_rpcs_service_only', (
    select count(*) = 2
      and bool_and(has_function_privilege('service_role',p.oid,'EXECUTE')
        and not has_function_privilege('anon',p.oid,'EXECUTE')
        and not has_function_privilege('authenticated',p.oid,'EXECUTE'))
    from pg_proc p
    where p.oid in (
      to_regprocedure('public.read_player_message_friends_v1(uuid,uuid,text)'),
      to_regprocedure('public.change_player_message_friend_v1(uuid,uuid,text,text,bigint)')
    )
  ),
  'friendship_insert_trigger', exists (
    select 1
    from pg_trigger t
    where t.tgrelid = to_regclass('public.messages')
      and t.tgname = 'require_player_message_friendship_before_insert'
      and t.tgfoid = to_regprocedure('public.require_player_message_friendship_v1()')
      and t.tgenabled = 'O'
  ),
  'purge_registry', exists (
    select 1 from public.get_game_data_purge_registry_digest_v1()
    where table_count = 208 and registry_sha256 = '046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb'
  ),
  'purge_fk_graph', exists (
    select 1 from public.get_game_data_purge_fk_graph_digest_v1()
    where edge_count = 462 and fk_graph_sha256 = '9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c'
  ),
  'purge_delete_order', exists (
    select 1 from public.get_game_data_purge_delete_order_digest_v1()
    where table_count = 207 and order_sha256 = '26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748'
  ),
  'no_advanced_purges', not exists (
    select 1
    from private.game_data_purge_requests
    where status not in ('completed','cancelled','failed')
      and (status = 'db_deleting' or db_delete_cursor <> 0)
  )
) as friendship_admission;
