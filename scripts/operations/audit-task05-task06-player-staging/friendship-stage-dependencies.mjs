import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const friendshipAdmissionSql = readFileSync(new URL('./friendship-stage-admission.sql',import.meta.url),'utf8').trimEnd();
export const friendshipAdmissionFields = [
  'primary_database','exact_upstream_migrations','friendship_table_rls','friendship_rpcs_service_only',
  'friendship_insert_trigger','purge_registry','purge_fk_graph','purge_delete_order','no_advanced_purges',
];

export function assertFriendshipDatabase(rows) {
  assert.ok(Array.isArray(rows) && rows.length===1, 'TASK05_TASK06_FRIENDSHIP_DATABASE_RESULT');
  const actual=rows[0].friendship_admission;
  assert.ok(actual && Object.keys(actual).length===friendshipAdmissionFields.length,'TASK05_TASK06_FRIENDSHIP_DATABASE_RESULT');
  for(const key of friendshipAdmissionFields) assert.equal(actual[key],true,`TASK05_TASK06_FRIENDSHIP_DEPENDENCY_${key.toUpperCase()}`);
}
