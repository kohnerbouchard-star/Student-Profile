# Econovaria Golden Five staging test environment

## Current status

The Golden Five fixture belongs to a retired staging project. Do not run the
commands below against current hosted environments or copy its identities
or credentials. Follow the [release runbook](release-pipeline.md#environment-setup)
for the dedicated Staff and Player acceptance fixture.

The [Golden Five contract](../../config/ci/suites/staging-golden-five-contract.yml)
still checks script syntax, package commands and fixture secret hygiene in
Domain validation. The separate manual acceptance workflow was retired.
Passing the contract cannot establish connected acceptance.

## Historical staging fixture

- Project reference: `eecvbssdvarfcykcfrny`
- Game: `Econovaria Golden Five`
- Public Game Code: `ECO-GOLDEN-FIVE-584`
- Lifecycle: active
- Provisioning: ready

The fixture contains five reusable players:

| Slot | Player ID | Arrival class |
| --- | --- | --- |
| 1 | `GOLD-ALPHA` | analyst |
| 2 | `GOLD-BRAVO` | builder |
| 3 | `GOLD-CHARLIE` | trader |
| 4 | `GOLD-DELTA` | maker |
| 5 | `GOLD-ECHO` | navigator |

Each player is assigned to a different country and has a completed Arrival grant, funded checking account, progression profile, residency state, and travel state.

Plaintext Player Access Codes are staging credentials. They must be stored only in the GitHub `staging` environment or Codespaces secrets and must never be committed.

## Historical repository commands

Validate the connected fixture and migration contract:

```bash
npm run staging:golden:verify
```

Run the full hosted acceptance after the same-origin staging gateway is available:

```bash
npm run test:staging
```

Start an interactive Codespaces preview:

```bash
npm run preview:staging:codespace
```

The Codespaces command starts the existing hardened staging gateway on an internal loopback port and exposes a separate private forwarded port. Only the Supabase publishable key enters the preview process. Service-role and database credentials are not accepted by the preview command.

Keep any Codespaces preview port private.

## Acceptance coverage

The connected fixture verifier checks:

- exact staging-project binding and production denial;
- required staging migrations;
- one active, ready golden game with the expected public Game Code;
- canonical content counts for Markets, Contracts, Store, Crafting, World, Arrival, and Story;
- exactly five complete players;
- five distinct country assignments;
- expected Arrival classes;
- completed grants and funded checking accounts;
- sanitized evidence with no raw UUIDs, credentials, JWTs, or Supabase keys.

The browser acceptance runs five isolated Playwright contexts concurrently and checks:

- Player web-session login;
- Dashboard, World, Banking, Store, Contracts, Market, Inventory, and Progression route rendering;
- no failed connected requests during each route;
- no browser-visible Authorization header;
- no raw UUIDs in rendered content;
- route and session persistence after refresh;
- clean logout for all five players.

Evidence is written under `/tmp/econovaria-golden-five` and uploaded by GitHub Actions for fourteen days.

## Operating rules

Do not use `Test` or `kohner's game` as automated fixtures. Those games are personal staging data and must remain unchanged.

Do not rotate the Golden Five Game Code outside the fixture contract. Do not place real student data in the golden game. Do not run destructive experiments against the fixture.

The browser journey is intentionally non-destructive in version 1. Economic mutations, Admin operations, and deterministic snapshot restoration should be added only with exact cleanup and post-cleanup zero-residue verification.
