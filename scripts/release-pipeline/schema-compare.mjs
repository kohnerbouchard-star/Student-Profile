import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { digest } from "./common.mjs";
import { exactDifferenceCounts } from "./schema-normalize.mjs";

// Disposable replay compares two exports from the same source with no hosted
// environment exceptions. Only bounded category counts leave this comparator.
export function compareSchemaSnapshots(leftInput, rightInput) {
  const withoutCaptureTime = (input) => {
    const value = structuredClone(input);
    for (const key of ["captured_at", "generated_at", "capturedAt", "generatedAt"]) delete value[key];
    return value;
  };
  const left = withoutCaptureTime(leftInput);
  const right = withoutCaptureTime(rightInput);
  const diagnostics = exactDifferenceCounts(left, right);
  assert.equal(diagnostics.status, "available", "Complete canonical schema/catalog exports are required");
  const leftSha256 = digest(left);
  const rightSha256 = digest(right);
  const matched = leftSha256 === rightSha256 && Object.values(diagnostics.categories).every((count) => count === 0);
  return { schemaVersion: 1, kind: "disposable-schema-repeatability", matched,
    status: matched ? "verified" : "blocked", leftSha256, rightSha256, boundedDiagnostics: diagnostics, containsSecretValues: false };
}

function main(argv) {
  assert.equal(argv.length, 4, "Usage: schema-compare.mjs --left <capture.json> --right <capture.json>");
  const args = Object.fromEntries([[argv[0], argv[1]], [argv[2], argv[3]]]);
  assert(args["--left"] && args["--right"], "Both --left and --right captures are required");
  const result = compareSchemaSnapshots(JSON.parse(readFileSync(args["--left"], "utf8")), JSON.parse(readFileSync(args["--right"], "utf8")));
  console.log(JSON.stringify(result, null, 2));
  if (!result.matched) process.exitCode = 2;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
