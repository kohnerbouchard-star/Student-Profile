import {
  assertPurgeRuntimeBinding,
  resolvePurgeRuntimeBinding,
} from "./runtimeBinding.ts";

Deno.test("game purge runtime binding maps only the canonical hosted environments", () => {
  assertEquals(
    resolvePurgeRuntimeBinding(
      "https://eecvbssdvarfcykcfrny.supabase.co",
      "staging-bucket",
    ),
    { environmentName: "staging", r2BucketName: "staging-bucket" },
  );
  assertEquals(
    resolvePurgeRuntimeBinding(
      "https://cgiukdjwicykrmtkhudh.supabase.co",
      "production-bucket",
    ),
    { environmentName: "production", r2BucketName: "production-bucket" },
  );
});

Deno.test("clean staging requires its exact HTTPS origin and configured bucket", () => {
  const bucket = "clean-staging-bucket";
  const preflight = {
    environmentConfigured: true,
    environmentName: "staging",
    r2BucketName: bucket,
  };
  const runtime = resolvePurgeRuntimeBinding(
    "https://hyagywlfurjjscsfxhkr.supabase.co",
    bucket,
  );
  assertEquals(runtime, { environmentName: "staging", r2BucketName: bucket });
  assertPurgeRuntimeBinding(preflight, runtime);
  assertThrows(
    () =>
      assertPurgeRuntimeBinding(
        { ...preflight, r2BucketName: "other" },
        runtime,
      ),
    "preflight_r2_bucket_mismatch",
  );

  for (
    const url of [
      "http://hyagywlfurjjscsfxhkr.supabase.co",
      "https://hyagywlfurjjscsfxhkr.supabase.co:8443",
      "https://hyagywlfurjjscsfxhkr.example.test",
      "https://unlisted-test-project.supabase.co",
    ]
  ) {
    const unrecognized = resolvePurgeRuntimeBinding(url, bucket);
    assertEquals(
      unrecognized.environmentName,
      new URL(url).hostname.split(".")[0],
    );
    assertThrows(
      () => assertPurgeRuntimeBinding(preflight, unrecognized),
      "preflight_environment_mismatch",
    );
  }
});

Deno.test("game purge runtime binding fails closed for missing or mismatched authority", () => {
  const runtime = {
    environmentName: "staging",
    r2BucketName: "staging-bucket",
  } as const;

  assertThrows(
    () => assertPurgeRuntimeBinding({}, runtime),
    "preflight_environment_not_configured",
  );
  assertThrows(
    () =>
      assertPurgeRuntimeBinding(
        {
          environmentConfigured: true,
          environmentName: "production",
          r2BucketName: "staging-bucket",
        },
        runtime,
      ),
    "preflight_environment_mismatch",
  );
  assertThrows(
    () =>
      assertPurgeRuntimeBinding(
        {
          environmentConfigured: true,
          environmentName: "staging",
          r2BucketName: "other-bucket",
        },
        runtime,
      ),
    "preflight_r2_bucket_mismatch",
  );
  assertPurgeRuntimeBinding(
    {
      environmentConfigured: true,
      environmentName: "staging",
      r2BucketName: "staging-bucket",
    },
    runtime,
  );
});

Deno.test("game purge runtime binding rejects missing runtime configuration", () => {
  assertThrows(
    () => resolvePurgeRuntimeBinding("", "bucket"),
    "runtime_config_missing",
  );
  assertThrows(
    () =>
      resolvePurgeRuntimeBinding(
        "https://eecvbssdvarfcykcfrny.supabase.co",
        "",
      ),
    "runtime_config_missing",
  );
});

function assertThrows(run: () => void, expectedMessage: string): void {
  let observed: unknown;
  try {
    run();
  } catch (error) {
    observed = error;
  }
  if (!(observed instanceof Error) || observed.message !== expectedMessage) {
    throw new Error(
      `Expected ${expectedMessage}, received ${String(observed)}`,
    );
  }
}

function assertEquals(actual: unknown, expected: unknown): void {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(`Expected ${right}, received ${left}`);
}
