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
    const [row] = await tx`select closed, binding,
      exists (select from pg_catalog.pg_db_role_setting
        where setrole = 'authenticator'::regrole and setdatabase = (select oid from pg_database where datname = current_database())
          and 'pgrst.db_pre_request=staging_admission.rest_check' = any(setconfig)
          and ('staging_admission.binding=' || binding) = any(setconfig)) as rest_configured,
      (select count(*)::int from pg_catalog.pg_roles r where r.rolname = any(${callers.map(id => 'admit_' + id)}::text[])
        and r.rolcanlogin and not r.rolsuper and not r.rolcreaterole
        and has_function_privilege(r.oid, 'staging_admission.enter(text,text)', 'execute')
        and has_function_privilege(r.oid, 'staging_admission.finish(uuid)', 'execute')
        and not has_function_privilege(r.oid, 'staging_admission.close(text)', 'execute')
        and not has_table_privilege(r.oid, 'staging_admission.fence', 'update')
        and not has_table_privilege(r.oid, 'staging_admission.activity', 'delete')) as registered,
      (select count(*)::int from staging_admission.activity) as active
      from staging_admission.fence where singleton and project_ref = 'hyagywlfurjjscsfxhkr'`;
    if (!row?.closed || row.binding !== binding || row.active !== 0 ||
        !row.rest_configured || row.registered !== callers.length) {
      throw Error('Staging admission configuration or drain is unverified');
    }
  });
}

export function openPreparationController(options, inspector) {
  const binding = digest({ ...options.identity, protocol: 'database-preparation-v1' });
  return openStagingController({ ...options, preparation: true,
    verifyPreparationAdmission: () => verifyClosed(inspector, binding) });
}
