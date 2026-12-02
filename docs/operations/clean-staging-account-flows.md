# Clean staging account flows

- Target Supabase project: ECON SIM STAGING CLEAN (`hyagywlfurjjscsfxhkr`). Use this project only. Do not copy production auth users, mail secrets, or templates.
- Confirm that the intended protected Preview belongs to the Vercel project `econovaria-staging-clean` and reports the clean staging project ref. Set `ECONOVARIA_BROWSER_ORIGIN` to that exact Preview origin. Set the staging Auth site URL and exact email redirect allowlist to the staging app and required callback paths. Do not use a wildcard or the staging project's unverified public alias.
- Configure a staging-only mail sender and test recipient. The staged verification endpoint's `ECONOVARIA_EMAIL_VERIFICATION_RETURN_URL` and the email verification link configuration must stay on the staging flow. Check the live signup mail settings before enabling either `bootstrap-api` or `classroom-api`, both of which can initiate signup. Use only test identities.
- Deploy the isolated recovery handler only after that configuration is verified. If target configuration is absent or invalid, clean staging intentionally refuses recovery without returning a token or linking to production. Preserve the existing production handler and its configuration.
- Verify signup → email verification → sign-in, and separately password reset → fresh sign-in and MFA, with a synthetic Staff account. Check the actual email host, browser return host, Supabase project ref, and final authorization. A deployed function or a passing health check does not complete this test.

This change prepares the recovery source; it does not deploy functions, change Auth settings, send mail, or perform recovery.
