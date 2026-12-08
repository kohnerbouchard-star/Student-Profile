# Econovaria Admin Runtime

The current repository runtime is **Admin v2**. Both `/admin` and `/admin/`
rewrite to [`admin/v2.html`](v2.html) in [`vercel.json`](../vercel.json). That
entrypoint loads [`v2/src/main.js`](v2/src/main.js), which verifies the current
HttpOnly session and selected game before mounting the console.

This description is based on source audit `580203930b6dca0453cc90bef41c8b18a33f5f44`
on **2026-12-08**. It describes repository wiring, not a hosted deployment
attestation.

## Application map and corrective work

- [Current system and domain map](../docs/architecture/econovaria-current-system-map.md)
- [Ordered audit remediation](../docs/roadmaps/econovaria-audit-remediation-2026-12-08.md)
- [Codex remediation prompt](../docs/prompts/econovaria-audit-remediation-prompt-v1.md)
- [Authoritative completion roadmap](../docs/roadmaps/econovaria-beta-completion-roadmap-v1.md)

All 18 product destinations have native v2 route controllers. The
[navigation registry](v2/src/core/navigation-registry.js) defines the groups,
permissions, and interaction modes; [the application](v2/src/app.js) composes
the concrete route controllers.

| Group | Routes |
| --- | --- |
| Overview | Overview |
| Operations | Players, Attendance |
| Finance | Market Monitor, Banking, Loans |
| Work | Contracts, Business Oversight, Crafting Operations |
| Trade | Store, Marketplace, Inventory |
| World | World Management, News & Event Monitor |
| Engagement | Messages, Progression |
| System | Settings, Logs |

Having a controller does not establish that every underlying capability is
complete. Business manufacturing orchestration, normal gameplay progression,
and the Admin notification feed have explicit gaps in the remediation plan.

## Runtime and transport ownership

The current entrypoint still uses shared files outside `v2/`:

- `../frontend/src/core/runtime-config.js` and `admin-game-selection.js`;
- `auth-session-manager.js`, `session-gate.js`, and `css/session-gate.css`;
- repository-owned assets under `admin/assets/` and other explicitly imported
  shared media.

Use the existing authenticated `/api/admin` transport. The
[v2 BFF transport](v2/src/api/admin-bff-transport.js) carries session, game,
CSRF, and idempotency context without installing a global fetch wrapper. The
server remains responsible for authorization and ownership. Do not add another
fetch/XHR interception layer or duplicate an authoritative economic write.

## Visual baseline and retained source

Preserve the accepted Admin visual system and the v2 route implementations.
The v606 bundle, styles, compatibility adapters, and related assets remain in
`admin/` as retained source and reference material. They are not the normal
`/admin/` entrypoint. Their presence alone neither requires their removal nor
proves they are active; inspect imports, HTML entrypoints, transport forwarding,
and regression coverage before retiring an individual file.

The earlier v606 comparison against commit
`2a1d223c3d986fbb75f8c0b87d93c53820ef2e35` is historical baseline evidence. It
must not be presented as a current v2 byte-equality result. Original interface
symbols and modal media remain repository assets; generic uploaded-media
fallbacks must not replace required interface assets.

## Current Player credential workflows

The native [Players route](v2/src/routes/players/PlayersRoute.js) separates
**Edit admin metadata** from **Update credentials**. The latter accepts a
replacement Player ID/RFID or Access Code without revealing the existing
credential. Leaving New Access Code blank preserves it; setting a new code
uses the authoritative session-revocation contract.

Single-player **Add Player** requires Player ID/RFID and Access Code, as defined
by [the current forms](v2/src/routes/players/PlayerForms.js). The separate
[CSV roster import](v2/src/routes/players/RosterCsvReview.js) accepts names,
generates credentials, and shows them once. Replaying an already committed
import does not create another roster or reveal the original Access Codes.
The roster presentation keeps internal Player UUIDs and existing sign-in
credentials hidden.

The former v606-only description of an Edit Player Profile popup and
browser-generated blank single-create credentials does not describe these v2
workflows.

## Validation and known gaps

For implementation work, use the required checks in
[CONTRIBUTING.md](../CONTRIBUTING.md), the relevant `test:admin-v2` and browser
suites in [package.json](../package.json), and the acceptance evidence for the
specific roadmap item. A successful source check or synthetic browser fixture
is not a substitute for required database or staging verification.

The notification drawer exists, but the current global
[Admin notification handler](../backend/supabase/functions/admin-api/adminGlobalRoutes.ts)
returns an empty list with `implementationStatus: "not_configured"`; the
[game summary](../backend/supabase/functions/admin-api/gameRoutes.ts) also
returns an empty notification list. This must be represented as an unavailable
capability, not verified zero notifications or a working delivery service.
Player notification functionality is a separate capability.
