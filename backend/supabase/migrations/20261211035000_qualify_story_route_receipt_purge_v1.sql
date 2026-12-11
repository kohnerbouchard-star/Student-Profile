-- Qualify the existing class-scoped cascade from World commands to route receipts.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- Serialize against confirmation, claim, and execution of a prior review.
lock table private.game_data_purge_requests in exclusive mode;

do $reconcile$
declare
  v_target record;
  v_definition text;
  v_previous_graph constant text := '9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c';
  v_route_graph constant text := '8f62e3bf0efbde61a10ca77f1be619ea3d6a24cf11a8dafbef76cffe477d70d0';
  v_review_anchor constant text := E'\n  select count(*) into v_block_feature\n';
  v_route_review constant text := $review$
  select count(*) into v_count
  from private.world_route_state_receipts as receipt_row
  where receipt_row.game_session_id = v_request.game_session_id;
  v_indirect := v_indirect || jsonb_build_array(jsonb_build_object(
    'table', 'private.world_route_state_receipts',
    'rows', v_count,
    'mode', 'parent_cascade',
    'parent', 'public.world_runtime_commands'
  ));
$review$;
begin
  if exists (
    select 1 from private.game_data_purge_requests
    where status not in ('completed', 'cancelled', 'failed')
      and (status in ('confirmed', 'r2_deleting', 'r2_deleted', 'db_deleting') or db_delete_cursor <> 0)
  ) then
    raise exception 'STORY_ROUTE_PURGE_REVIEW_RECONCILIATION_REQUIRED';
  end if;

  if not exists (
    select 1 from public.get_game_data_purge_registry_digest_v1()
    where table_count = 208
      and registry_sha256 = '046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb'
  ) or not exists (
    select 1 from public.get_game_data_purge_fk_graph_digest_v1()
    where edge_count = 463 and fk_graph_sha256 = v_route_graph
  ) or not exists (
    select 1 from public.get_game_data_purge_delete_order_digest_v1()
    where table_count = 207
      and order_sha256 = '26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748'
  ) then
    raise exception 'STORY_ROUTE_PURGE_INPUT_DRIFT';
  end if;

  for v_target in select * from (values
    ('public.execute_game_data_purge_db_batch_v2(uuid,integer)', '1d42b535d692af954b68734f58f886baac30a3c29b5899be4ef648b88e4ca461'),
    ('public.finalize_game_data_purge_v1(uuid)', '4dc74ee8a1974e4b9f65c1d283c109544723ae449803824dad1c7bba0241a269')
  ) as expected(signature, sha256) loop
    v_definition := pg_get_functiondef(v_target.signature::regprocedure);
    if encode(sha256(convert_to(v_definition, 'UTF8')), 'hex') <> v_target.sha256
      or strpos(v_definition, v_previous_graph) = 0
      or strpos(v_definition, 'v_fk_count <> 462') = 0 then
      raise exception 'STORY_ROUTE_PURGE_ROUTINE_DRIFT:%', v_target.signature;
    end if;
    execute replace(replace(v_definition, v_previous_graph, v_route_graph), 'v_fk_count <> 462', 'v_fk_count <> 463');
  end loop;

  v_definition := pg_get_functiondef('private.build_game_data_purge_review_v2(uuid)'::regprocedure);
  if encode(sha256(convert_to(v_definition, 'UTF8')), 'hex')
       <> 'ae77d68cd5d0e187ccc554b73e2bd483f7cbedc0747cf82fdd4391fb5d25c09e'
    or strpos(v_definition, v_review_anchor) = 0 then
    raise exception 'STORY_ROUTE_PURGE_REVIEW_DRIFT';
  end if;
  execute replace(v_definition, v_review_anchor, v_route_review || v_review_anchor);
end;
$reconcile$;

commit;
