-- Canonical release fingerprint for all application schemas.
-- Pair with export-runtime-catalog-v2.sql for views, extension and scheduler hashes.
-- Column ordinals and generated OID names vary after forward-only convergence.
-- Generated guard identities use their exact trigger bindings; bodies, owners,
-- grants and security settings remain in evidence and must compare exactly.
begin transaction read only;

with routine_export_names as (
  select p.oid,
    case when p.proname ~ '^game_purge_guard_[0-9]+_[0-9]+_v1$' then
      'game_purge_guard_binding_' || encode(sha256(convert_to(coalesce((
        select jsonb_agg(jsonb_build_array(n.nspname, c.relname, t.tgname)
          order by n.nspname, c.relname, t.tgname)::text
        from pg_trigger t join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where t.tgfoid = p.oid and not t.tgisinternal
      ), '[]'), 'UTF8')), 'hex')
    else p.proname::text end as export_name
  from pg_proc p where p.prokind in ('f', 'p')
), relevant_role_oids as (
  select oid
  from pg_roles
  where rolname in (
    'anon',
    'authenticated',
    'service_role',
    'authenticator',
    'postgres',
    'supabase_admin'
  )
  union
  select n.nspowner
  from pg_namespace n
  where n.nspname in ('public', 'private', 'economy_private')
  union
  select c.relowner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private', 'economy_private')
  union
  select p.proowner
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private', 'economy_private')
),
relevant_roles as (
  select distinct oid
  from relevant_role_oids
)
select jsonb_build_object(
  'schemaVersion', 'econovaria.release-integrity.raw-schema-evidence.v2',
  'structural', jsonb_build_object(
    'schemas', (
      select coalesce(jsonb_agg(jsonb_build_object('name', n.nspname) order by n.nspname), '[]'::jsonb)
      from pg_namespace n
      where n.nspname in ('public', 'private', 'economy_private')
    ),
    'relations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'name', c.relname,
        'kind', c.relkind,
        'persistence', c.relpersistence,
        'options', c.reloptions,
        'replicaIdentity', c.relreplident
      ) order by n.nspname, c.relname), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'economy_private')
        and c.relkind in ('r', 'p', 'v', 'm', 'S')
    ),
    'columns', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', table_schema,
        'table', table_name,
        'name', column_name,
        'dataType', data_type,
        'udtSchema', udt_schema,
        'udtName', udt_name,
        'nullable', is_nullable,
        'default', column_default,
        'identity', is_identity,
        'generated', is_generated,
        'characterMaximumLength', character_maximum_length,
        'numericPrecision', numeric_precision,
        'numericPrecisionRadix', numeric_precision_radix,
        'numericScale', numeric_scale,
        'datetimePrecision', datetime_precision,
        'intervalType', interval_type,
        'collationSchema', collation_schema,
        'collationName', collation_name,
        'domainSchema', domain_schema,
        'domainName', domain_name,
        'identityGeneration', identity_generation,
        'identityStart', identity_start,
        'identityIncrement', identity_increment,
        'identityMinimum', identity_minimum,
        'identityMaximum', identity_maximum,
        'identityCycle', identity_cycle,
        'generationExpression', generation_expression
      ) order by table_schema, table_name, column_name), '[]'::jsonb)
      from information_schema.columns
      where table_schema in ('public', 'private', 'economy_private')
    ),
    'constraints', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'table', c.relname,
        'name', con.conname,
        'type', con.contype,
        'definition', pg_get_constraintdef(con.oid, true),
        'validated', con.convalidated,
        'deferrable', con.condeferrable,
        'initiallyDeferred', con.condeferred
      ) order by n.nspname, c.relname, con.conname), '[]'::jsonb)
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'economy_private')
    ),
    'indexes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', schemaname,
        'table', tablename,
        'name', indexname,
        'definition', indexdef
      ) order by schemaname, tablename, indexname), '[]'::jsonb)
      from pg_indexes
      where schemaname in ('public', 'private', 'economy_private')
    ),
    'routines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'name', exported.export_name,
        'kind', p.prokind,
        'arguments', pg_get_function_identity_arguments(p.oid),
        'result', pg_get_function_result(p.oid),
        'language', l.lanname,
        'securityDefiner', p.prosecdef,
        'configuration', p.proconfig,
        'definitionSha256', encode(sha256(convert_to(case when exported.export_name <> p.proname then
          regexp_replace(pg_get_functiondef(p.oid), '^CREATE OR REPLACE FUNCTION [^(]+[(]',
            format('CREATE OR REPLACE FUNCTION %I.%I(', n.nspname, exported.export_name))
          else pg_get_functiondef(p.oid) end, 'UTF8')), 'hex')
      ) order by n.nspname, exported.export_name, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb)
      from pg_proc p
      join routine_export_names exported on exported.oid = p.oid
      join pg_namespace n on n.oid = p.pronamespace
      join pg_language l on l.oid = p.prolang
      where n.nspname in ('public', 'private', 'economy_private')
        and p.prokind in ('f', 'p')
    ),
    'triggers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'table', c.relname,
        'name', t.tgname,
        'definition', case when exported.export_name <> function_row.proname then
          replace(pg_get_triggerdef(t.oid, true), function_row.proname, exported.export_name)
          else pg_get_triggerdef(t.oid, true) end
      ) order by n.nspname, c.relname, t.tgname), '[]'::jsonb)
      from pg_trigger t
      join pg_proc function_row on function_row.oid = t.tgfoid
      join routine_export_names exported on exported.oid = t.tgfoid
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'economy_private')
        and not t.tgisinternal
    )
  ),
  'authorization', jsonb_build_object(
    'schemaGrants', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'grantor', pg_get_userbyid(a.grantor),
        'grantee', case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
        'privilege', a.privilege_type,
        'grantable', a.is_grantable
      ) order by n.nspname, case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end, a.privilege_type), '[]'::jsonb)
      from pg_namespace n
      cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
      where n.nspname in ('public', 'private', 'economy_private')
    ),
    'schemaOwners', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'owner', pg_get_userbyid(n.nspowner)
      ) order by n.nspname), '[]'::jsonb)
      from pg_namespace n
      where n.nspname in ('public', 'private', 'economy_private')
    ),
    'relationOwners', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'relation', c.relname,
        'kind', c.relkind,
        'owner', pg_get_userbyid(c.relowner)
      ) order by n.nspname, c.relname), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'economy_private')
        and c.relkind in ('r', 'p', 'v', 'm', 'S')
    ),
    'routineOwners', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'routine', exported.export_name,
        'arguments', pg_get_function_identity_arguments(p.oid),
        'owner', pg_get_userbyid(p.proowner)
      ) order by n.nspname, exported.export_name, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb)
      from pg_proc p
      join routine_export_names exported on exported.oid = p.oid
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private', 'economy_private')
        and p.prokind in ('f', 'p')
    ),
    'roleAttributes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', r.rolname,
        'superuser', r.rolsuper,
        'inherit', r.rolinherit,
        'createRole', r.rolcreaterole,
        'createDatabase', r.rolcreatedb,
        'canLogin', r.rolcanlogin,
        'replication', r.rolreplication,
        'bypassRls', r.rolbypassrls
      ) order by r.rolname), '[]'::jsonb)
      from pg_roles r
      join relevant_roles rr on rr.oid = r.oid
    ),
    'roleMemberships', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', role_role.rolname,
        'member', member_role.rolname,
        'grantor', grantor_role.rolname,
        'adminOption', membership.admin_option
      ) order by role_role.rolname, member_role.rolname, grantor_role.rolname), '[]'::jsonb)
      from pg_auth_members membership
      join pg_roles role_role on role_role.oid = membership.roleid
      join pg_roles member_role on member_role.oid = membership.member
      join pg_roles grantor_role on grantor_role.oid = membership.grantor
      where membership.roleid in (select oid from relevant_roles)
         or membership.member in (select oid from relevant_roles)
    ),
    'rowSecurity', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', n.nspname,
        'relation', c.relname,
        'enabled', c.relrowsecurity,
        'forced', c.relforcerowsecurity
      ) order by n.nspname, c.relname), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'economy_private')
        and c.relkind in ('r', 'p')
    ),
    'policies', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'schema', schemaname,
        'table', tablename,
        'name', policyname,
        'permissive', permissive,
        'roles', roles,
        'command', cmd,
        'using', qual,
        'check', with_check
      ) order by schemaname, tablename, policyname), '[]'::jsonb)
      from pg_policies
      where schemaname in ('public', 'private', 'economy_private')
    ),
    'tableGrants', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'grantor', grantor,
        'grantee', grantee,
        'schema', table_schema,
        'table', table_name,
        'privilege', privilege_type,
        'grantable', is_grantable
      ) order by grantee, table_schema, table_name, privilege_type, grantor), '[]'::jsonb)
      from information_schema.table_privileges
      where table_schema in ('public', 'private', 'economy_private')
    ),
    'routineGrants', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'grantor', pg_get_userbyid(grant_acl.grantor),
        'grantee', case
          when grant_acl.grantee = 0 then 'PUBLIC'
          else pg_get_userbyid(grant_acl.grantee)
        end,
        'schema', n.nspname,
        'routine', exported.export_name,
        'arguments', pg_get_function_identity_arguments(p.oid),
        'privilege', grant_acl.privilege_type,
        'grantable', grant_acl.is_grantable
      ) order by
        case when grant_acl.grantee = 0 then 'PUBLIC' else pg_get_userbyid(grant_acl.grantee) end,
        n.nspname,
        exported.export_name,
        pg_get_function_identity_arguments(p.oid),
        grant_acl.privilege_type,
        pg_get_userbyid(grant_acl.grantor)
      ), '[]'::jsonb)
      from pg_proc p
      join routine_export_names exported on exported.oid = p.oid
      join pg_namespace n on n.oid = p.pronamespace
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as grant_acl
      where n.nspname in ('public', 'private', 'economy_private')
        and p.prokind in ('f', 'p')
    ),
    'defaultPrivileges', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', defaclrole::regrole::text,
        'schema', coalesce(n.nspname, ''),
        'objectType', defaclobjtype,
        'acl', defaclacl::text
      ) order by defaclrole::regrole::text, coalesce(n.nspname, ''), defaclobjtype), '[]'::jsonb)
      from pg_default_acl d
      left join pg_namespace n on n.oid = d.defaclnamespace
      where n.nspname in ('public', 'private', 'economy_private') or d.defaclnamespace = 0
    )
  )
)::text;

rollback;
