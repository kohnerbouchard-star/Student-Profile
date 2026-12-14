begin transaction read only;
select jsonb_build_object(
  'projectRef', 'hyagywlfurjjscsfxhkr',
  'migrations', jsonb_agg(jsonb_build_object(
    'version', version,
    'name', coalesce(name, ''),
    'statementCount', cardinality(statements),
    'statementSha256', encode(sha256(convert_to(array_to_string(statements, E'\n'), 'UTF8')), 'hex')
  ) order by version)
)::text from supabase_migrations.schema_migrations;
rollback;
