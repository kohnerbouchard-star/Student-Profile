import configuration from '../../../config/release/environments.json' with { type: 'json' };
import { digest } from '../common.mjs';
import { openStagingController } from '../staging-controller.mjs';

// Independent from the application connections. Never seal or reopen from a
// probe. A timeout, missing singleton or residual activity refuses a receipt.
export async function verifyClosed(sql, binding) {
  return sql.begin('isolation level read committed read only', async tx => {
    await tx`set local lock_timeout = '3s'`;
    await tx`select pg_advisory_xact_lock(183606, 1163)`;
    const callers = configuration.environments.staging.maintenance.externalCallers;
    const principals = callers.map(id => 'admit_' + id);
    // Inspect effective privileges of both the application logins and the
    // observer. A privileged observer cannot establish independent evidence.
    const [row] = await tx`with identities as (
      select r.*, r.rolname = current_user as observer
      from pg_catalog.pg_roles r where r.rolname = current_user or r.rolname = any(${principals}::text[])
    ), scoped as (
      select r.* from identities r
      where r.rolcanlogin and not (r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls)
        and pg_has_role(r.oid, case when r.observer then 'staging_admission_inspector' else 'staging_admission_app' end::name, 'USAGE')
        and not exists (select from pg_roles other where other.oid <> r.oid
          and other.rolname <> case when r.observer then 'staging_admission_inspector' else 'staging_admission_app' end
          and pg_has_role(r.oid, other.oid, 'MEMBER'))
        and has_schema_privilege(r.oid, 'staging_admission', 'USAGE')
        and not has_schema_privilege(r.oid, 'staging_admission', 'CREATE')
        and has_function_privilege(r.oid, 'staging_admission.enter(text,text)', 'execute') = (not r.observer)
        and has_function_privilege(r.oid, 'staging_admission.finish(uuid)', 'execute') = (not r.observer)
        and not has_function_privilege(r.oid, 'staging_admission.close(text)', 'execute')
        and not exists (
          select from (values ('staging_admission.fence'::regclass), ('staging_admission.activity'::regclass)) t(relation)
          where has_table_privilege(r.oid, t.relation, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
             or has_any_column_privilege(r.oid, t.relation, 'INSERT,UPDATE,REFERENCES')
        )
    )
    select closed, binding, current_user = session_user as direct_login,
      exists (select from pg_catalog.pg_db_role_setting
        where setrole = 'authenticator'::regrole and setdatabase = (select oid from pg_database where datname = current_database())
          and 'pgrst.db_pre_request=staging_admission.rest_check' = any(setconfig)
          and ('staging_admission.binding=' || binding) = any(setconfig)) as rest_configured,
      (select count(*)::int from scoped) as registered,
      (select count(*)::int from staging_admission.activity) as active
      from staging_admission.fence where singleton and project_ref = 'hyagywlfurjjscsfxhkr'`;
    if (!row?.closed || row.binding !== binding || row.active !== 0 || !row.direct_login ||
        !row.rest_configured || row.registered !== principals.length + 1) {
      throw Error('Staging admission configuration or drain is unverified');
    }
    return true;
  });
}

export function openPreparationController(options, inspector) {
  const binding = digest({ ...options.identity, protocol: 'database-preparation-v1' });
  return openStagingController({ ...options, preparation: true,
    verifyPreparationAdmission: () => verifyClosed(inspector, binding) });
}
