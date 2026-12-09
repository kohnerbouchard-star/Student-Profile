# AUDIT-20261208-05 campaign-effects

Status `IMPLEMENTED_NOT_MERGED` in [draft PR #1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107), owner `fix/audit-20261208-05-campaign-effects`, implementation commit `fc3ba6e744a7f0b3942f8b64147bc1ab15806365`. Parent intake `AUDIT-20261208`.

`AUDIT-20261208-05` Campaign tranche. Active program validation rejects unsupported cutscene publication, Contract creation, and player impacts before work is queued. The normal bounded claim path records a terminal unsupported disposition for eligible legacy queued work. Admin surfaces the reason and preserves recovery for supported failures. The five supported effects and Storyline retain their owners.

The scoped and native PostgreSQL regressions passed. Frozen World tests passed 237 cases, focused Admin World consumer tests passed 39, and all 28 Edge roots typechecked. Final mounted checks are tracked with this draft. The forward migration remains outside the independently approved Phase 15 release suffix.

Clean staging applied the exact migration from `67a3d5873180e54e278a857f9818b1bbf48e8918` with source SHA-256 `9ff9711f27f6ed1186e1eb33036d437310d0b9604054ad4de0e5cc553af3b303`. The protected SQL proof rejected the three unsupported effect kinds, reached terminal disposition for legacy queued work, and replayed one supported notification without a duplicate delivery. The fixture rolled back. [Migration apply receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48010950792/job/147291262601) [Protected Campaign proof](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653/job/147305667060)

Integration with main `a837a4086896fa1be2c335c52ec789b3a8456a94` retains those Campaign source bytes and both Manufacturing forward migrations with their separate replay registrations. The integrated head requires fresh PR checks. [Exact-head verification](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107/checks)
