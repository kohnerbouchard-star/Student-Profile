import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { demand, digest, HASH, hash } from './common.mjs';

// Changes to these maintained capture/restore contracts require a new drill.
// Application, documentation and unrelated release changes do not.
const PROCEDURE_FILES = [
  'scripts/release-pipeline/backup-evidence.mjs',
  'scripts/release-pipeline/common.mjs',
  'scripts/release-pipeline/controls.mjs',
  'scripts/release-pipeline/custody.mjs',
  'scripts/release-pipeline/recovery-compatibility.mjs',
  'scripts/release-pipeline/recovery.mjs',
  'scripts/release-pipeline/restore.mjs',
];

// No passwords, role settings/custom GUC values, credentials or user data.
// These public bootstrap facts are not present in a schema-only archive.
export const recoveryBootstrapSql = `SELECT encode(sha256(convert_to(jsonb_build_object(
  'extensions', (SELECT coalesce(jsonb_agg(jsonb_build_array(e.extname,e.extversion,n.nspname,r.rolname,e.extrelocatable)
    ORDER BY e.extname COLLATE "C"),'[]'::jsonb) FROM pg_extension e
    JOIN pg_namespace n ON n.oid=e.extnamespace JOIN pg_roles r ON r.oid=e.extowner),
  'roles', (SELECT coalesce(jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,
    rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,extract(epoch FROM rolvaliduntil))
    ORDER BY rolname COLLATE "C"),'[]'::jsonb) FROM pg_roles),
  'memberships', (SELECT coalesce(jsonb_agg(jsonb_build_array(r.rolname,m.rolname,g.rolname,
    a.admin_option,a.inherit_option,a.set_option) ORDER BY r.rolname COLLATE "C",m.rolname COLLATE "C",g.rolname COLLATE "C"),'[]'::jsonb)
    FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member
    JOIN pg_roles g ON g.oid=a.grantor))::text,'UTF8')),'hex') AS bootstrap_sha256`;

export async function recoveryProcedureSha256(root) {
  const files = [];
  for (const name of PROCEDURE_FILES) {
    const file = path.join(root, name);
    demand((await lstat(file)).isFile(), 'RECOVERY_PROCEDURE', 'Recovery procedure inputs must be regular source files.');
    files.push({ path: name, sha256: hash(await readFile(file)) });
  }
  return digest({ format: 'postgresql-custom-full-database', schemaNormalization: 1, files });
}

/** Hash SQL derived from the actual custom archive, never a second snapshot.
 * Remove only pg_dump's outer nonce and version/time comments. Preserve every
 * SQL statement, owner, ACL and function body, including similar-looking text.
 * This SQL is a private hash input and must never be executed as a restore. */
export function schemaArchiveSha256(sql) {
  demand(typeof sql === 'string' && sql.length > 0 && Buffer.byteLength(sql) <= 64 * 1024 * 1024,
    'RECOVERY_SCHEMA', 'Expected a bounded PostgreSQL schema export from the archive.');
  const lines = sql.split('\n');
  const firstStatement = lines.findIndex(line => /^SET [a-z_]+ = /u.test(line));
  const footer = lines.lastIndexOf('-- PostgreSQL database dump complete');
  demand(lines.includes('-- PostgreSQL database dump') && firstStatement > 0 && footer > firstStatement,
    'RECOVERY_SCHEMA', 'Unrecognized schema export framing.');
  let trailerStart = footer;
  while (trailerStart > firstStatement && /^(?:--.*)?$/u.test(lines[trailerStart - 1])) trailerStart--;
  const before = lines.slice(0, firstStatement);
  const after = lines.slice(trailerStart);
  const opening = before.filter(line => /^\\restrict [A-Za-z0-9]+$/u.test(line));
  const closing = after.filter(line => /^\\unrestrict [A-Za-z0-9]+$/u.test(line));
  demand(opening.length <= 1 && closing.length === opening.length &&
    (!opening.length || opening[0].slice('\\restrict '.length) === closing[0].slice('\\unrestrict '.length)),
  'RECOVERY_SCHEMA', 'Schema restriction framing is incomplete or inconsistent.');
  const normalized = [
    ...before.filter(line => !/^\\restrict [A-Za-z0-9]+$/u.test(line) &&
      !/^-- Dumped (?:from database|by pg_dump) version \d+(?:\.\d+)+(?: .*)?$/u.test(line) &&
      !/^-- Started on \d{4}-\d{2}-\d{2} .+$/u.test(line)),
    ...lines.slice(firstStatement, trailerStart),
    ...after.filter(line => !/^\\unrestrict [A-Za-z0-9]+$/u.test(line) &&
      !/^-- Completed on \d{4}-\d{2}-\d{2} .+$/u.test(line)),
  ].join('\n');
  return hash(normalized);
}

const FIELDS = ['schemaVersion', 'exportScope', 'postgresMajor', 'pgDumpMajor', 'schemaSha256', 'bootstrapSha256',
  'procedureSha256', 'encryptionKeyReference'];
export function validRecoveryCompatibility(value) {
  return Boolean(value && Object.keys(value).length === FIELDS.length && FIELDS.every(key => Object.hasOwn(value, key)) &&
    value.schemaVersion === 1 && value.exportScope === 'postgresql-custom-full-database' &&
    value.postgresMajor === 17 && value.pgDumpMajor === 17 && HASH.test(value.schemaSha256 ?? '') && HASH.test(value.bootstrapSha256 ?? '') &&
    HASH.test(value.procedureSha256 ?? '') && /^age-sha256:[a-f0-9]{64}$/u.test(value.encryptionKeyReference ?? ''));
}

export function captureCompatibility({ schemaSha256, bootstrapSha256, procedureSha256, versions, encryptionKeyReference }) {
  const value = { schemaVersion: 1, exportScope: 'postgresql-custom-full-database',
    postgresMajor: Number(versions?.postgres?.split('.')[0]), pgDumpMajor: Number(versions?.pgDump?.split('.')[0]),
    schemaSha256, bootstrapSha256, procedureSha256, encryptionKeyReference };
  demand(validRecoveryCompatibility(value), 'RECOVERY_COMPATIBILITY', 'Capture compatibility facts are missing or invalid.');
  return value;
}

export function recoveryCompatible(left, right, procedureSha256) {
  return validRecoveryCompatibility(left) && validRecoveryCompatibility(right) && HASH.test(procedureSha256 ?? '') &&
    left.procedureSha256 === procedureSha256 && right.procedureSha256 === procedureSha256 && digest(left) === digest(right);
}
