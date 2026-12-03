# Clean staging account flows

- Target Supabase project: ECON SIM STAGING CLEAN (`hyagywlfurjjscsfxhkr`). Use this project only. Do not copy production auth users, mail secrets, or templates.
- Confirm that the intended protected Preview belongs to the Vercel project `econovaria-staging-clean` and reports the clean staging project ref. Set `ECONOVARIA_BROWSER_ORIGIN` to that exact Preview origin. Set the staging Auth site URL and exact email redirect allowlist to the staging app and required callback paths. Do not use a wildcard or the staging project's unverified public alias.
- Configure a staging-only mail sender and test recipient. The staged verification endpoint's `ECONOVARIA_EMAIL_VERIFICATION_RETURN_URL` and the email verification link configuration must stay on the staging flow. Check the live signup mail settings before enabling either `bootstrap-api` or `classroom-api`, both of which can initiate signup. Use only test identities.
- Deploy the isolated recovery handler only after that configuration is verified. If target configuration is absent or invalid, clean staging intentionally refuses recovery without returning a token or linking to production. Preserve the existing production handler and its configuration.
- Verify signup → email verification → sign-in, and separately password reset → fresh sign-in and MFA, with a synthetic Staff account. Check the actual email host, browser return host, Supabase project ref, and final authorization. A deployed function or a passing health check does not complete this test.

This change prepares the recovery source; it does not deploy functions, change Auth settings, send mail, or perform recovery.


## 2026-12-03 source reconciliation

Normal integration of main a61559cff558f7071d1a3569c8e1364ba539d832 preserves the original recovery return-target behavior and production binding. Current inventory is regenerated; actual PR1077 authority and both exact integrated Roster source pins are retained. Local Node22 root tests, all 28 Edge-root typechecks, and 23 focused recovery/suffix contracts passed. Full backend smoke is in progress; fresh exact-head CI remains required. No hosted Auth, sender, preview environment, email or password-reset action was performed.


## Source-only acceptance preparation — 2026-12-03

NOT_RUN for live acceptance. Preserve existing PR1077 head f5d2264f08ba0e8c97558e1cdeab9ee3414f97aa and prepare only pure target-rejection and production-isolation regressions. The helper, handlers, production destinations, configuration, sender and runtime remain byte-identical to that head. The generated URL in tests uses a synthetic token and identifies no deployed preview. No HTTP request, reset mail, account/factor action, provider change or release dispatch is performed by these tests.

The configured browser origin identifies one generated protected Vercel deployment, not a branch alias. Before a separately authorized synthetic Staff journey, assemble one acceptance record binding all of: immutable deployment ID; independently verified served source Git SHA with its evidence hash; clean Supabase project hyagywlfurjjscsfxhkr; the exact HTTPS return origin; and synthetic Staff reset, fresh sign-in and MFA completion evidence. READY provider metadata currently lacks a Git SHA and cannot establish served-source identity. Do not substitute another ready preview, infer identity from a branch label, or use production users/mail/templates.

The planned record must initially have outcome NOT_RUN and leave deployment ID, served source SHA, return origin and journey receipt unset until independently evidenced. Evidence must contain no token, password, OTP, recovery secret or personal data. An approved later acceptance must fail closed if project, source or origin differs and must keep every redirect on that exact reviewed origin. A health response, configuration review or source test does not complete the journey. This plan grants no live authorization or permission to change settings.

Production reset/sign-in constants remain the legacy econovaria.vercel.app destinations. PR735's source-only workflow correction does not change them. Their route checks and any change belong to a separately authorized production release; do not perform those probes as PR cleanup. After735's decision, reconcile1077 with actual main, retain both exact opt-outs/current CSP and actual-number authority, regenerate inventory only as required, bind complete pair pins and run fresh exact-head source qualification. PR1069's retired transport and19-versus15 receipt scope are independent holds, not prerequisites to these pure tests.

Local Node22.23.1 qualification:34 recovery contract cases pass, including16 staging-origin rejection variants,10 production-input isolation cases and unknown/retired database rejection. Only this plan, its existing tests and the additive roadmap change; runtime/workflow/configuration bytes remain original-head-identical. This is an unreferenced preparation object; no exact-current-main/CI or live acceptance claim.


## Held current-main source integration — 2026-12-03

OPS-STAGE-001 remains IMPLEMENTED_NOT_MERGED; hosted acceptance NOT_RUN. Normally integrate exact main9e836247fb0d420ac6295273cf5a5f2ece4b8df2 into preserved review b5a3c024698b190d982f71e110174088646bc0d0 and published f5d2264f08ba0e8c97558e1cdeab9ee3414f97aa history. Hold the existing draft ref until735 is decided; this review object must not queue CI. After that decision, reconcile the actual resulting main before any separately authorized ordinary draft update. No merge or execution authorization is granted.

The recovery helper, both handlers and34-case pure test suite remain byte-identical to b5a3c024. Preserve the exact configured generated-deployment rule, HTTPS/origin-only validation, rejection of credentials/ports/path/query/fragment/lookalikes/branch aliases, unknown/retired project rejection, and fixed legacy production reset/sign-in destinations. No provider preview is substituted or source identity inferred. All34 pure local cases pass on Node22.23.1. No handler request, hosted synthetic Staff journey, reset email or other live activity is run. The earlier hosted-acceptance plan remains NOT_RUN, with deployment ID/independently evidenced served SHA/exact return origin/journey receipt unset pending separate authorization and evidence.

Current-main release, Story, purger, Dashboard, Banking, root dependencies and Player source remain intact. Vercel configuration is exact current main plus this branch's existing false exclusion; all main exclusions and clean staging CSP are preserved. The suffix contract differs only by the corresponding exact false expectation. No workflow changes. Static inventory regeneration adds only the retained returnTarget.ts source count (1669 to1670); no other debt/count change. Actual PR1077 authority retains all original and current-main required/critical checks, exact13-path scope and false deployment/mutation/secret grants. Both Roster roles must identify one complete combined source carrier before the held update is considered reviewable.

Static11-path trigger inspection selects zero direct feature-branch push workflow. Hypothetical main push selects neither the web-session route observer, release orchestrator/observer nor admin-password-recovery-release. Applying jobs retain current-main manual-only guards; the domain-activation workflow remains a tokenless contract. This is preparation only: repeat exact trigger qualification on actual post735 main before publishing. No project setting, Auth sender/template, environment secret, deployment protection or release packet changes. No hosted data access, reset/mail, dispatch, deployment, merge or branch deletion.


## Post-735 ordinary draft qualification — 2026-12-03

PR735 merged. Normally integrate exact main b044b6aa8879faf62db1f023fcd646068cb8bd59 into preserved review7846f094 and original published f5d2264f history. This supersedes the earlier735 source-publication hold only: one normal update of the existing draft may queue exact source CI after current-ref, trigger and pair verification. Keep draft; no merge or hosted acceptance authorization. Hosted acceptance remains NOT_RUN with immutable deployment ID, independently verified served SHA, exact return origin and synthetic Staff journey/MFA receipts still unset.

The helper, both handlers and34 pure cases remain exact7846f094 bytes. Preserve the configured generated-deployment origin rule, fail-closed URL/project validation and unchanged legacy production reset/sign-in paths. Current main's six origin/CORS source fixes, inert held route/release proposals, live read-only packet locks, PR871 boundary and all release/approval guards remain unchanged. Actual PR1077 verification requirements retain all prior identities plus current-main PR735 checks (193 required,114 critical); no grant or scope expansion. Configuration remains exact main plus the existing1077 false exclusion, with strict suffix expectation, clean-staging CSP and all existing branch exclusions preserved. Static inventory remains1670, the single retained helper above current main1669.

Local Node22.23.1/npm10.9.8/Deno2.9.3 qualification: exact-lock installs and full root npm test pass;166 focused recovery/ownership/release/suffix/authority cases pass, retaining all34 pure cases. Core TypeScript passes. Aggregate Edge typing stops at the unchanged frozen SDK2.108.2 esm.sh connection refusal; full smoke is attempted without changing that import or any pin. Exact public-carrier source scope, pair equivalence and131 Roster regressions plus fresh hosted source CI remain gates. No actual or synthetic hosted reset/email or account journey is performed.

Static push/merge trigger receipt (no execution):

```json
{
  "sourceMain": "b044b6aa8879faf62db1f023fcd646068cb8bd59",
  "preservedReview": "7846f094395073238c441b47da13cf1b54e130f5",
  "hostedAcceptance": "NOT_RUN",
  "directFeatureBranchPushMatches": 0,
  "candidatePaths": [
    "backend/supabase/functions/admin-email-verification/index.ts",
    "backend/supabase/functions/admin-password-recovery/index.ts",
    "backend/supabase/functions/admin-password-recovery/returnTarget.ts",
    "docs/architecture/inventories/econovaria-architecture-inventory-v2.json",
    "docs/operations/clean-staging-account-flows.md",
    "docs/operations/contracts/player-cross-cutting/pr-1077.json",
    "docs/roadmaps/econovaria-beta-completion-roadmap-v1.md",
    "scripts/admin-password-recovery-contract.test.mjs",
    "scripts/operations/staging-suffix-qualification/contract.test.mjs",
    "scripts/roster-connected/sources.json",
    "vercel.json"
  ],
  "mainPushReleaseRequestMatched": false,
  "mainPushRouteObserverMatched": false,
  "mainPushRecoveryReleaseMatched": false,
  "workflowRunSubscription": "Only web-session release observer; live observation requires original push(main), whose orchestrator path is not selected.",
  "deploymentEnabledRules": "Exact feature branch and main false; sole true release/production; sole tracked root vercel.json.",
  "protectedJobs": [
    {
      "path": ".github/workflows/admin-v2-production-cutover.yml",
      "event": "push",
      "id": "production",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/admin-v2-production-cutover.yml",
      "event": "pull_request",
      "id": "production",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/edge-function-inventory-converge.yml",
      "event": "push",
      "id": "staging",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/edge-function-inventory-converge.yml",
      "event": "push",
      "id": "production",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/edge-function-inventory.yml",
      "event": "pull_request",
      "id": "live-attestation",
      "if": "github.event_name == 'workflow_dispatch'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "staging-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "production-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "publish-release-branch",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "staging-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "production-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "publish-release-branch",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/release-integrity.yml",
      "event": "pull_request",
      "id": "live-parity",
      "if": "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/staging-readiness-preflight.yml",
      "event": "pull_request",
      "id": "staging-preflight",
      "if": "github.event_name == 'workflow_dispatch'"
    }
  ]
}
```

The selected non-applying jobs validate source or disposable fixtures. Every selected hosted deployment/live-attestation/parity/publisher job retains a manual dispatch condition; neither a branch push nor ordinary main merge satisfies it. The existing Branch Hygiene closed-event source is unchanged; this source publication does not close or merge the PR or delete its branch. No provider override/root/source identity is inferred from READY metadata. No hosted Auth/data/settings, release request, dispatch, deployment protection, email/reset, merge or branch deletion changes.
