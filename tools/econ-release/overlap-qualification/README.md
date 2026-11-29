# Staging overlap qualification, CI only

This directory is a review packet, not an active migration or Edge deployment.
The 15 historical migration files are unchanged. The two SQL prototypes run
only in the disposable tests here. The forward handler patch targets the
separate reviewed forward-reset prototype, not the historical deployed v20
handler or an unrestricted recovery route; apply only as review input.

GitHub reruns the pure decision checks and the two independent PostgreSQL
fixtures on ARM64, with no deployment environment, provider secrets, hosted
database, or network inside the test container. It also verifies the retained
local 468→483 rehearsal evidence and every referenced migration body's bytes.
That mounted local run used synthetic accounts and real local Auth, PostgreSQL,
PostgREST and TOTP. GitHub does not rerun the full mounted Auth/storage suite in
this workflow. The retained fixture number is not a baseline or deployment
receipt for live staging. An unknown old reset or already-sent external delete
remains unresolved, regardless of the result here.
