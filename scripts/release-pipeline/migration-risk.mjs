import assert from "node:assert/strict";

const levels = { A: 0, B: 1, C: 2 };
const transactionControl = /^(?:BEGIN\b|START\s+TRANSACTION\b|COMMIT\b|END\b|ROLLBACK\b|ABORT\b|SAVEPOINT\b|RELEASE\b|PREPARE\s+TRANSACTION\b)/iu;

// This lexer only identifies SQL statement boundaries and quoted regions. It is
// deliberately not a PostgreSQL semantic parser or a claim of migration safety.
export function splitSqlStatements(sql) {
  assert.equal(typeof sql, "string", "SQL must be text");
  assert(!sql.includes("\0"), "SQL contains a NUL byte");
  const statements = [];
  let start = 0;
  let code = "";
  let searchText = "";
  let i = 0;
  const finish = (end) => {
    if (code.trim()) statements.push({ start, end, sql: sql.slice(start, end), code: code.trim(), searchText });
    start = end;
    code = "";
    searchText = "";
  };
  while (i < sql.length) {
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      i = end === -1 ? sql.length : end;
      code += " ";
      searchText += " ";
    } else if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) { depth += 1; i += 2; }
        else if (sql.startsWith("*/", i)) { depth -= 1; i += 2; }
        else i += 1;
      }
      assert.equal(depth, 0, "Unterminated SQL block comment");
      code += " ";
      searchText += " ";
    } else if (sql[i] === "'" || sql[i] === '"') {
      const quotedStart = i;
      const quote = sql[i];
      const escaped = quote === "'" && /(?:^|[^A-Za-z0-9_$\u0080-\uFFFF])E$/iu.test(sql.slice(Math.max(0, i - 2), i));
      i += 1;
      let closed = false;
      while (i < sql.length) {
        if (escaped && sql[i] === "\\") { i += 2; continue; }
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) { i += 2; continue; }
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      assert(closed, "Unterminated SQL quoted value");
      code += quote === '"' ? " quoted_identifier " : " literal ";
      searchText += sql.slice(quotedStart, i);
    } else if (sql[i] === "$" && (i === 0 || !/[A-Za-z0-9_$\u0080-\uFFFF]/u.test(sql[i - 1]))) {
      const marker = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u.exec(sql.slice(i))?.[0];
      if (marker) {
        const end = sql.indexOf(marker, i + marker.length);
        assert(end !== -1, "Unterminated SQL dollar-quoted value");
        searchText += sql.slice(i, end + marker.length);
        i = end + marker.length;
        code += " dollar_body ";
      } else { code += sql[i]; searchText += sql[i]; i += 1; }
    } else if (sql[i] === "\\") {
      throw new Error("psql meta-commands are not allowed in migration SQL");
    } else if (sql[i] === ";") {
      searchText += ";";
      i += 1;
      finish(i);
    } else {
      code += sql[i];
      searchText += sql[i];
      i += 1;
    }
  }
  finish(sql.length);
  return statements;
}

export function prepareTransactionalSql(raw, { allowEnvelope = true } = {}) {
  const statements = splitSqlStatements(raw);
  assert(statements.length > 0, "Empty migration SQL");
  let body = statements;
  if (/^BEGIN(?:\s+(?:WORK|TRANSACTION))?$/iu.test(statements[0].code)) {
    assert(allowEnvelope, "Transaction envelope is not allowed here");
    assert(statements.length >= 3 && /^COMMIT(?:\s+(?:WORK|TRANSACTION))?$/iu.test(statements.at(-1).code),
      "Migration BEGIN requires a final COMMIT envelope");
    body = statements.slice(1, -1);
  }
  for (const statement of body) {
    assert(!transactionControl.test(statement.code), "Migration may not control the release transaction");
    assert(!/^(?:VACUUM\b|CREATE\s+DATABASE\b|DROP\s+DATABASE\b|ALTER\s+SYSTEM\b|REINDEX\b.*\bCONCURRENTLY\b|CREATE\s+(?:UNIQUE\s+)?INDEX\b.*\bCONCURRENTLY\b|DROP\s+INDEX\b.*\bCONCURRENTLY\b|COPY\b|CALL\b)/isu.test(statement.code),
      "Unsupported non-transactional or externally executing SQL; use a separately reviewed operation");
    assert(!/^(?:SET|RESET)\b(?!\s+LOCAL\s+(?:lock_timeout|statement_timeout|idle_in_transaction_session_timeout)\s*(?:=|TO\b))/iu.test(statement.code),
      "Migration session settings must be approved local timeouts");
    assert(!/^DISCARD\b/iu.test(statement.code), "Migration may not discard the release transaction state");
  }
  // A newline before the separator terminates a final single-line comment.
  return body.map((statement) => `${statement.sql}\n;`).join("\n");
}

export function classifyMigrationRisk({ version, name, sql, metadata }) {
  assert(/^\d{14}$/u.test(version ?? ""), "Migration risk version is invalid");
  assert(metadata && Object.hasOwn(levels, metadata.riskClass), `Reviewed risk metadata is required for ${version}`);
  assert(typeof metadata.reason === "string" && metadata.reason.trim().length >= 12, `Risk reason is required for ${version}`);
  assert.equal(metadata.transactional, true, `Migration ${version} requires a separate non-transactional release procedure`);
  for (const field of ["requiredWorkers", "affectedCallers"]) {
    assert(Array.isArray(metadata[field]) && metadata[field].every((value) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_./:-]*$/u.test(value)),
      `Risk metadata ${field} is invalid for ${version}`);
  }
  // The maintenance controller restores an exact pre-existing job snapshot.
  // It has no implemented authority for creating, enabling, or redefining jobs
  // mid-release. Conservatively reject scheduler-related source, including
  // dynamic SQL and function bodies; metadata cannot opt out of this gate.
  // Quoted bodies and dynamic SQL are retained in this conservative scan;
  // top-level comments are discarded without collapsing identifier boundaries.
  // Definitions/strings referring to cron's namespace also need the strategy.
  const schedulerText = splitSqlStatements(sql).map((row) => row.searchText).join("\n");
  if (/\bcron"?\s*\./iu.test(schedulerText) ||
    /\b(?:SET(?:\s+LOCAL)?\s+search_path\s*(?:=|TO)|set_config\s*\(\s*'search_path'\s*,)[^;]*\bcron\b/iu.test(schedulerText)) {
    const error = new Error(`Migration ${version} contains scheduler-related SQL; the canonical release pipeline requires an implemented maintenance-aware scheduler strategy before it can apply this migration`);
    error.code = "MIGRATION_SCHEDULER_STRATEGY_REQUIRED";
    error.riskClass = "C";
    throw error;
  }
  prepareTransactionalSql(sql);
  const statements = splitSqlStatements(sql).filter(({ code }) => !/^BEGIN(?:\s+(?:WORK|TRANSACTION))?$|^COMMIT(?:\s+(?:WORK|TRANSACTION))?$/iu.test(code));
  let inferredClass = "A";
  const reasons = [];
  for (const { code } of statements) {
    if (/^(?:DO|GRANT|REVOKE)\b|\b(?:DROP|TRUNCATE|DELETE)\b|\bALTER\s+(?:ROLE|USER|SYSTEM)\b|\bSECURITY\s+DEFINER\b|\b(?:ENABLE|DISABLE)\s+(?:ROW\s+LEVEL\s+SECURITY|TRIGGER)\b|\bALTER\s+COLUMN\b/iu.test(code)
      || /\b(?:economy_private|accounting|ledger_entries|wallets|balances)\b/iu.test(code)) {
      inferredClass = "C";
      reasons.push("Destructive, authorization, or economic schema operation");
    } else if (!/^(?:CREATE\s+(?:UNLOGGED\s+)?TABLE\b|CREATE\s+(?:UNIQUE\s+)?INDEX\b|COMMENT\s+ON\b|SET\s+LOCAL\s+(?:lock_timeout|statement_timeout|idle_in_transaction_session_timeout)\b)/iu.test(code)) {
      if (levels[inferredClass] < levels.B) inferredClass = "B";
      reasons.push("Behavior, data, permissions, or unclassified SQL requires compatibility review");
    }
  }
  // Names are additional escalation signals, never a substitute for SQL review.
  if (/(?:^|_)(?:purge|rls|permission|privilege|settlement|payment|funded|ledger|economic|economy|authorization|friendship)(?:_|$)/iu.test(name ?? "")) {
    inferredClass = "C";
    reasons.push("Migration name identifies a critical data or authorization path");
  }
  const riskClass = levels[metadata.riskClass] >= levels[inferredClass] ? metadata.riskClass : inferredClass;
  const requiresMaintenance = riskClass === "C" || metadata.requiresMaintenance === true;
  if (riskClass === "C") {
    assert(metadata.requiredWorkers.length + metadata.affectedCallers.length > 0,
      `Critical migration ${version} must identify affected workers or callers`);
  }
  return {
    version, declaredClass: metadata.riskClass, inferredClass, riskClass, requiresMaintenance,
    reason: metadata.reason, escalationReasons: [...new Set(reasons)],
    requiredWorkers: [...new Set(metadata.requiredWorkers)].sort(),
    affectedCallers: [...new Set(metadata.affectedCallers)].sort(),
  };
}

export function summarizeMigrationRisk(risks) {
  const riskClass = risks.reduce((highest, row) => levels[row.riskClass] > levels[highest] ? row.riskClass : highest, "A");
  return {
    riskClass,
    requiresMaintenance: risks.some((row) => row.requiresMaintenance),
    requiredWorkers: [...new Set(risks.flatMap((row) => row.requiredWorkers))].sort(),
    affectedCallers: [...new Set(risks.flatMap((row) => row.affectedCallers))].sort(),
  };
}
