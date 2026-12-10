# Econovaria

Econovaria is a classroom economic simulation with a Player Terminal, an
administrator console, and a Supabase-backed domain/API layer. Players use
country-linked currencies, banking and loans, Contracts, Businesses, Crafting,
Store and Marketplace trading, inventory, travel, messaging, and a simulated
stock market. Staff configure and supervise game sessions through Admin v2.
Implemented surfaces and their remaining integration gaps are mapped in the
current source audit below.

## Current application documentation

The latest source audit covers `main` at
`580203930b6dca0453cc90bef41c8b18a33f5f44` on **2026-12-08**. It establishes
repository ownership and known gaps; it does not certify the deployed runtime.

- [Current system and domain map](docs/architecture/econovaria-current-system-map.md)
  — feature ownership, browser/API boundaries, workers, and audit limits.
- [Ordered audit remediation](docs/roadmaps/econovaria-audit-remediation-2026-12-08.md)
  — the six approved corrective tasks and their acceptance evidence.
- [Codex remediation prompt](docs/prompts/econovaria-audit-remediation-prompt-v1.md)
  — executable instructions for that sequence.
- [Authoritative completion roadmap](docs/roadmaps/econovaria-beta-completion-roadmap-v1.md)
  — scope intake, item status, dependencies, and completion rules.

## Production status

The source audit does not authorize production promotion or establish hosted
parity. Release readiness and blockers remain governed by the completion
roadmap and change-control evidence. Do not deploy from an unmerged branch or
make manual schema changes.

The current browser boundaries are the Admin and Player HttpOnly BFFs and their
canonical API services. `classroom-api` remains a compatibility surface for
bounded server-side forwarding and retained migration coverage; browser runtime
must not target it directly. Its lifecycle and retirement conditions are
maintained in
[the Classroom API documentation](backend/supabase/functions/classroom-api/README.md).

Release and historical operational context is maintained in:

- `docs/operations/production-grade-execution-plan.md`
- `docs/operations/production-manifest-2026-07-17.json`
- `docs/operations/production-change-control.md`
- `docs/operations/legacy-service-containment.md`

## Repository map

| Path | Current responsibility |
| --- | --- |
| `player-terminal/` | Current Player application: 16 routes, host-session integration, feature views, and visibility-aware refresh. |
| `admin/v2.html`, `admin/v2/` | Current Admin entrypoint and 18 native route controllers; `/admin` and `/admin/` rewrite to this entrypoint. |
| `admin/` outside `v2/` | Shared authentication/session helpers, assets, retained v606 source, and compatibility code; inspect callers before retirement. |
| `frontend/` | Shared runtime configuration, game selection, assets, and retained earlier frontend source; some helpers are still loaded by the current applications. |
| `api/` | Browser-facing session and proxy boundaries. |
| `backend/src/` | Domain logic, contracts, repositories, and platform adapters. |
| `backend/supabase/migrations/` | The normal database change path, including transactional economics and SQL scheduling. |
| `backend/supabase/functions/` | Edge service sources; use the deployment inventory to distinguish canonical, compatibility, temporary, and source-only entries. |
| `scripts/` | Source, architecture, browser, and database validation. |
| `docs/` | Operations, audits, plans, research, and worldbuilding. |

The current source entrypoints are [Player Terminal](player-terminal/index.html)
and [Admin v2](admin/v2.html); the hosting rewrites are in [vercel.json](vercel.json).
Retained source is not proof of an active runtime. Preserve required shared
helpers and compatibility callers, and never dual-write balances, inventory,
rewards, Contracts, or stock state.

## Local verification

Use the pinned Node release in `.nvmrc` and install both lockfiles.

```zsh
nvm use
npm ci
npm --prefix backend ci
npm test
npm --prefix backend run typecheck:all
npm --prefix backend run smoke
```

For a static UI-only preview, run:

```zsh
python3 -m http.server 4173 --bind 127.0.0.1
```

This static server does not provide a connected authenticated session. Open
`http://127.0.0.1:4173/` only for layout inspection.

For connected development using the disposable local Supabase stack, run:

```zsh
npm run dev:local
```

Sign in from `http://127.0.0.1:4173/` and select a game to open Admin V2.
Direct entry at `http://127.0.0.1:4173/admin/` also serves Admin V2. The
selected game stays in the `?game=...` query. This local entry does not change
the connected staging launcher below.

With the repository's Playwright Chromium installed and port 4173 free, run
`npm run test:admin-v2:local-launcher-browser` to exercise sign-in and game
selection through this launcher, then make one synthetic Attendance scan and
verify its reward, with loopback-only fixtures. Add
`-- --http-only` to check the HTTP path when Chromium is unavailable; that mode
does not exercise the browser. Neither mode starts Supabase or uses a database.

For connected Admin and Player login against staging, use the repository-owned
local gateway. Supply the public staging publishable key through your local
environment; do not commit it into the repository.

```zsh
export ECONOVARIA_STAGING_PUBLISHABLE_KEY='replace-with-staging-publishable-key'

python3 scripts/local-staging-gateway.py \
  --project-ref eecvbssdvarfcykcfrny \
  --publishable-key "$ECONOVARIA_STAGING_PUBLISHABLE_KEY" \
  --port 4173 \
  --open
```

Then open:

- Login: `http://127.0.0.1:4173/`
- Admin: `http://127.0.0.1:4173/admin/`
- Player: `http://127.0.0.1:4173/player-terminal/`

The gateway sends Supabase Auth directly to the staging project and proxies only
Edge Function traffic through loopback. This preserves strict staging CORS while
allowing authenticated localhost testing. A game join code remains valid until
an administrator explicitly resets it; normal sign-in must not require a new
game code.

Database migrations must also pass the Docker-backed `Database Replay` GitHub
workflow, which resets a blank Supabase database twice and runs database lint.

## Security boundaries

- Public Supabase publishable keys may appear in browser configuration; service
  role keys, passwords, access codes, session tokens, and refresh tokens may not
  appear in commits, logs, issues, or artifacts.
- Browser identity is not authority. Every privileged route must authenticate,
  resolve the actor, and prove ownership of the target game before service-role
  access.
- Every game/player relationship must preserve `game_session_id` scope.
- Money, reward, inventory, attendance, contract, and trading writes must be
  transactional and idempotent.

See `CONTRIBUTING.md` for branch, pull-request, migration, and release rules.
