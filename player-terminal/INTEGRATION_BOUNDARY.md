# Player Terminal Integration Boundary

**Current CI ownership.** The [Player Terminal suite](../config/ci/suites/player-terminal-verify.yml) selects `player_chromium` through Browser validation. Keep changes within the reviewed PR scope. Changes to validation belong in the suite and [compiler](../docs/operations/ci-validation.md#maintaining-suites).

This directory contains the isolated Econovaria player-terminal v7.4 baseline and its frontend-only verification tools.

## Historical v7.4 import scope

The package is intentionally **not connected to production Supabase or the deployed Edge Functions**. It is being imported as the visual and interaction baseline for the v7.5 API-readiness hardening release.

## Ownership boundary

Work in this branch may change:

- `player-terminal/**`
- the former package verification workflow (retired)

Work in this branch must not change:

- `backend/**`
- `admin/**`
- the existing `frontend/**`
- root `index.html`, `app.js`, or `styles.css`
- Supabase migrations, Edge Functions, RLS policies, or deployed configuration
- production hosting or routing configuration

The existing root player application and admin console remain the production paths until a later, explicitly reviewed cutover.

## Backend connection policy

When integration begins, the terminal must connect through authenticated, server-owned API boundaries such as `classroom-api`. It must not query or mutate economic tables directly from the browser.

The first staging slice should be limited to:

1. player session handoff;
2. dashboard read;
3. Store quote and purchase;
4. authoritative inventory refresh.

No additional route should be enabled until its capability, response contract, authorization, idempotency, and refresh behavior are verified.

## Collision policy for the original import

The original import kept frontend and backend changes separate. If another branch modifies a protected path listed above, resolve that work outside this branch rather than pulling backend changes into the player-terminal commit.
