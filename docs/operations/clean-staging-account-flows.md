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
