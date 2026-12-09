-- Local review only. Pair with friendship migration and worker deployment.
-- Do not execute against a hosted database without qualifying the release.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';
lock table private.game_data_purge_requests in share row exclusive mode;
do $guard$
begin
 if exists (select 1 from private.game_data_purge_requests
    where status not in ('completed','cancelled','failed')
      and (status='db_deleting' or db_delete_cursor<>0)) then
   raise exception 'FRIENDSHIP_PURGE_CURSOR_RECONCILIATION_REQUIRED';
 end if;
 if not exists(select 1 from public.get_game_data_purge_registry_digest_v1() where table_count=207 and registry_sha256='7bcda40cfba058b0a712782671ba91cb3c50b29adb1bbe105dfbf84998907ac3')
 or not exists(select 1 from public.get_game_data_purge_fk_graph_digest_v1() where edge_count=462 and fk_graph_sha256='9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c')
 or not exists(select 1 from public.get_game_data_purge_delete_order_digest_v1() where table_count=206 and order_sha256='19c4c6bf8e005c53c6dddfadcf63d5c5e955307a63d93b0343f48d73c4504897') then
   raise exception 'FRIENDSHIP_PURGE_INPUT_DRIFT';
 end if;
end;
$guard$;

insert into private.game_data_purge_table_registry(table_schema,table_name)
 values ('public','message_player_friendships');

truncate table private.game_data_purge_delete_order_v1;
insert into private.game_data_purge_delete_order_v1 (
  position,
  table_schema,
  table_name,
  dependency_depth
)
with recursive registry as (
  select
    registry_row.table_schema::text collate "C" as table_schema,
    registry_row.table_name::text collate "C" as table_name
  from private.game_data_purge_table_registry as registry_row
  where not (
    registry_row.table_schema = 'public'
    and registry_row.table_name = 'entitlements'
  )
), edges as (
  select
    child_namespace.nspname::text collate "C" as child_schema,
    child.relname::text collate "C" as child_table,
    parent_namespace.nspname::text collate "C" as parent_schema,
    parent.relname::text collate "C" as parent_table
  from pg_catalog.pg_constraint as constraint_row
  join pg_catalog.pg_class as child
    on child.oid = constraint_row.conrelid
  join pg_catalog.pg_namespace as child_namespace
    on child_namespace.oid = child.relnamespace
  join pg_catalog.pg_class as parent
    on parent.oid = constraint_row.confrelid
  join pg_catalog.pg_namespace as parent_namespace
    on parent_namespace.oid = parent.relnamespace
  where constraint_row.contype = 'f'
    -- This one cascade is the deliberate cycle break documented above. The
    -- request table has no DELETE guard; every other registered FK remains
    -- child-first so a parent cascade cannot run under the wrong table token.
    and not (
      child_namespace.nspname = 'public'
      and child.relname = 'store_offer_withdrawal_requests'
      and constraint_row.conname =
          'store_offer_withdrawal_requests_offer_id_fkey'
    )
    and exists (
      select 1
      from registry as item
      where item.table_schema = child_namespace.nspname::text collate "C"
        and item.table_name = child.relname::text collate "C"
    )
    and exists (
      select 1
      from registry as item
      where item.table_schema = parent_namespace.nspname::text collate "C"
        and item.table_name = parent.relname::text collate "C"
    )
    and not (
      child_namespace.nspname = parent_namespace.nspname
      and child.relname = parent.relname
    )
), walk(
  root_schema,
  root_table,
  node_schema,
  node_table,
  depth,
  path
) as (
  select
    table_schema,
    table_name,
    table_schema,
    table_name,
    0,
    array[table_schema || '.' || table_name]
  from registry
  union all
  select
    walk.root_schema,
    walk.root_table,
    edge.child_schema,
    edge.child_table,
    walk.depth + 1,
    walk.path || (edge.child_schema || '.' || edge.child_table)
  from walk
  join edges as edge
    on edge.parent_schema = walk.node_schema
   and edge.parent_table = walk.node_table
  where not (edge.child_schema || '.' || edge.child_table) = any (walk.path)
    and walk.depth < 250
), ranked as (
  select
    root_schema as table_schema,
    root_table as table_name,
    max(depth)::integer as dependency_depth
  from walk
  group by root_schema, root_table
), generated as (
  select
    row_number() over (
      order by dependency_depth asc, table_schema, table_name
    )::integer as position,
    table_schema,
    table_name,
    dependency_depth
  from ranked
)
select position, table_schema, table_name, dependency_depth
from generated
order by position;

do $finish$
declare
 target record;
 definition text;
begin
 if not exists(select 1 from public.get_game_data_purge_registry_digest_v1() where table_count=208 and registry_sha256='046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb')
 or not exists(select 1 from public.get_game_data_purge_fk_graph_digest_v1() where edge_count=462 and fk_graph_sha256='9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c')
 or not exists(select 1 from public.get_game_data_purge_delete_order_digest_v1() where table_count=207 and order_sha256='26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748')
 or not exists(select 1 from private.game_data_purge_delete_order_v1 f, private.game_data_purge_delete_order_v1 p
   where f.table_schema='public' and f.table_name='message_player_friendships'
     and p.table_schema='public' and p.table_name='players' and f.position<p.position) then
   raise exception 'FRIENDSHIP_PURGE_OUTPUT_DRIFT';
 end if;
 for target in select * from (values
  ('public.execute_game_data_purge_db_batch_v2(uuid,integer)', 'b52001a93064ad4609fd5f7e4b471250e731d4610c5302ef0bdb5e8af4dddcc8'),
  ('public.finalize_game_data_purge_v1(uuid)', 'f3904e8d5df8fd96f5311a0299e4d8e2ba87715bfb4dd9177b9c53b03f220d2e')
 ) as expected(signature,sha256)
 loop
  definition:=pg_get_functiondef(target.signature::regprocedure);
  if encode(sha256(convert_to(definition,'UTF8')),'hex')<>target.sha256 then
    raise exception 'FRIENDSHIP_PURGE_ROUTINE_DRIFT:%',target.signature;
  end if;
  definition:=replace(replace(replace(definition,'7bcda40cfba058b0a712782671ba91cb3c50b29adb1bbe105dfbf84998907ac3','046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb'),'0c932d6e620cec801b527e81f3e4d3e91bd8d70fd4fb45d6e1a72166ff0c7a82','9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c'),'19c4c6bf8e005c53c6dddfadcf63d5c5e955307a63d93b0343f48d73c4504897','26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748');
  definition:=replace(definition,'v_fk_count <> 460','v_fk_count <> 462');
  -- Original reviewed definitions: 207 is the registry/finalizer bound,
  -- while 206 is the delete-order bound. Change them without collision.
  definition:=regexp_replace(definition, '\m207\M', '208', 'g');
  definition:=regexp_replace(definition, '\m206\M', '207', 'g');
  execute definition;
 end loop;
end;
$finish$;
commit;
