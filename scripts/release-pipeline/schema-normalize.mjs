import assert from "node:assert/strict";
import { stable } from "./common.mjs";

const ignoredRootMetadata = new Set(["captured_at", "generated_at", "capturedAt", "generatedAt"]);
const countCap = 9999;
export const GROUPS = Object.freeze({
  "econovaria.phase15.catalog-supplement.v2": {
    catalog: ["schemas", "extensions", "views", "routineSecurity", "triggers", "cron"],
  },
  "econovaria.release-integrity.raw-schema-evidence.v2": {
    structural: ["schemas", "relations", "columns", "constraints", "indexes", "routines", "triggers"],
    authorization: ["schemaGrants", "schemaOwners", "relationOwners", "routineOwners", "roleAttributes", "roleMemberships",
      "rowSecurity", "policies", "tableGrants", "routineGrants", "defaultPrivileges"],
  },
});

const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const keys = (value) => Object.keys(value).filter((key) => !ignoredRootMetadata.has(key)).sort();
const sameKeys = (value, expected) => object(value) && stable(keys(value)) === stable([...expected].sort());

function countDifferences(left, right) {
  if (Object.is(left, right)) return 0;
  if (Array.isArray(left) && Array.isArray(right)) {
    let count = Number(left.length !== right.length);
    for (let i = 0; i < Math.min(left.length, right.length) && count < countCap; i += 1) count += countDifferences(left[i], right[i]);
    return Math.min(countCap, count);
  }
  if (object(left) && object(right)) {
    let count = 0;
    for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
      count += !Object.hasOwn(left, key) || !Object.hasOwn(right, key) ? 1 : countDifferences(left[key], right[key]);
      if (count >= countCap) return countCap;
    }
    return count;
  }
  return 1;
}

// Schema and catalog groups are mandatory: omitted authorization evidence must
// never be treated as an empty, matching collection.
export function exactDifferenceCounts(left, right) {
  try {
    const groups = GROUPS[left?.schemaVersion];
    assert(groups && left.schemaVersion === right?.schemaVersion);
    const catalog = Object.hasOwn(groups, "catalog");
    const expectedRoot = catalog ? ["schemaVersion", ...groups.catalog] : ["schemaVersion", ...Object.keys(groups)];
    for (const input of [left, right]) {
      assert(sameKeys(input, expectedRoot));
      for (const [group, names] of Object.entries(groups)) {
        const source = catalog ? input : input[group];
        if (!catalog) assert(sameKeys(source, names));
        assert(names.every((name) => Array.isArray(source[name]) && source[name].every(object)));
      }
    }
    const categories = {};
    for (const [group, names] of Object.entries(groups)) {
      for (const name of names) categories[`${group}.${name}`] = countDifferences(catalog ? left[name] : left[group][name], catalog ? right[name] : right[group][name]);
    }
    return { status: "available", countCap, countsAtCapAreLowerBounds: true, categories };
  } catch {
    return { status: "invalid", countCap, countsAtCapAreLowerBounds: true, categories: null };
  }
}

// These are the existing reviewed local/hosted platform differences. Exact tuple
// validation precedes removal; this is not a role-name or grant wildcard waiver.
const hostedLogin = Object.freeze({ role: "postgres", member: "cli_login_postgres", grantor: "supabase_admin", adminOption: false });
const localPlatform = Object.freeze([
  Object.freeze({ role: "supabase_functions_admin", member: "postgres", grantor: "supabase_admin", adminOption: false }),
  Object.freeze({ role: "supabase_realtime_admin", member: "postgres", grantor: "supabase_admin", adminOption: false }),
]);
const sameMembership = (row, expected) => row?.role === expected.role && row?.member === expected.member;

function requireMembership(rows, expected, count) {
  const matching = rows.filter((row) => sameMembership(row, expected));
  assert.equal(matching.length, count, "Reviewed hosted role-membership count differs");
  assert(matching.every((row) => stable(row) === stable(expected)), "Reviewed hosted role-membership tuple differs");
}

export function normalizeSupabaseHostedPair(canonical, hosted) {
  const left = structuredClone(canonical);
  const right = structuredClone(hosted);
  const leftRows = left?.authorization?.roleMemberships;
  const rightRows = right?.authorization?.roleMemberships;
  assert(Array.isArray(leftRows) && Array.isArray(rightRows), "Role-membership evidence is required");
  requireMembership(leftRows, hostedLogin, 0);
  requireMembership(rightRows, hostedLogin, 1);
  for (const membership of localPlatform) {
    requireMembership(leftRows, membership, 1);
    requireMembership(rightRows, membership, 0);
  }
  const managed = [hostedLogin, ...localPlatform];
  const strip = (rows) => rows.filter((row) => !managed.some((entry) => sameMembership(row, entry)));
  left.authorization.roleMemberships = strip(leftRows);
  right.authorization.roleMemberships = strip(rightRows);
  return {
    left, right,
    validation: {
      profile: "supabase-hosted-live-v1", canonicalLocalPlatformMemberships: 2, hostedLoginMemberships: 1,
      ignoredMembershipIdentities: managed.map(({ role, member }) => ({ role, member })),
    },
  };
}
