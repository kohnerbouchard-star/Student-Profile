# Player Buy settlement and Admin verification

16 December 2026, Asia/Seoul. Local evidence on `feat/econovaria-frontend-redesign-freshness-20261210`. [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Previous checkpoint and paired classroom evidence](market-estimates-and-admin-recovery-dec16.md).

## Source and acceptance

| Scope | Source |
| --- | --- |
| Installed Player and local Stock owner | `06dcbc32c78cc82c09205cf216fd92b20500d14e`, tree `6c9c20ec08e7b268c6fbb73b4782e34714724eb1`. 3,131 installed Git blobs verified. |
| Admin verification behavior | `4695a807c1d9689c15e595249d6ebc920541fcc1`, tree `d53a542f832c5a9c35cc34cab3d81a6278630a2a`. |
| Final Admin candidate including the tab clipping fix and regenerated architecture inventory | `99ecad925e57c606e4034697223f271da328541c`, tree `7e89d332ffce52d87d43be921de06dd4b502d415`. |
| Shared between these revisions | Player tree `22807853a2f723186692099280beedd4a4812618`, backend `43fac6ec4daef82f9cd721103ad58953372b6c83`, Admin app `eb644c14248b682d9b0515b535ed1616cd572242`. The changed staff sign-in code lives under `frontend`. |

[UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) blob `f7312441f3d95979e677751abe0afaf23b68e28d` and [execution instructions](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) blob `bd8937e2ca7628888df12067293c213eb08afe44` apply. The reviewed states address P0 Market price refusal versus unconfirmed trade, safe staff recovery wording and truthful shared-device instructions. FRD-012/016/020 remain IN_PROGRESS and FRD-013 remains IMPLEMENTED_NOT_MERGED. FRD-200 receives evidence only. Full screen, paired staging, copy, accessibility and release acceptance remain open.

## FRD-012/020 · Player Market

The installed Player used the existing local Edge handlers, PostgREST and disposable PostgreSQL, with synthetic accounts, controlled time, session, capability and bootstrap fixtures. Each run replayed 510 migrations with five provider extension statements excluded. Scheduler metadata was inert. The installed runtime manifest SHA-256 was `59b1cb8c9f83e66ad4deedb75cee850af0635911a9fe1722fa7c26c35cf43d8b`. No live accounts or hosted calls were required for settlement.

| Browser viewport | Lost response | Independent refusal |
| --- | --- | --- |
| Chromium 147.0.7727.15 · 320 × 568 | `run.WWuFNj` | `run.La5KF4` |
| WebKit 26.4 · 768 × 1024 | `run.6PGc7K` | `run.Gc6gGd` |
| Chromium 147.0.7727.15 · 1366 × 768 | `run.BFAdDN` | `run.H7L3kC` |

1. Two adjacent exact prices map to one JavaScript number. The wrong price returned 409 without business effects. The correct purchase settled 0.0001 ARC at tick 42 at ELD 999,999,999,999.9997 per share. Checking fell from ELD 100,000,001 to ELD 1. Each database recorded one order, one trade, one funding quote, one bank transaction and a balanced ledger.
2. After commit the reply was deliberately dropped. The Player saw “Trade unconfirmed” and “Retry same order”. Tick 43 advanced the price to ELD 999,999,999,999.9998. The original terms and focus survived. Reusing the request key returned “Order already completed” with the original receipt and no second debit. The refreshed graph went from 32 to 33 observations. Another Player and another class each received 404.
3. In each separate refusal run the price moved before the first settlement. The minimized order progressed from waiting to “Order declined. The price changed.” The open review retained its original terms and payment fingerprint. A single submission returned 409. The opening and closing checking balances matched. No order, trade, bank transaction or stock ledger entry was created. One directory refresh after dismissal showed tick 43.

Local evidence under `work/frd020-native-buy-dec16` includes `assert-state.py`, `assert-refusal.py`, six browser folders, and the following file sets. The existing collector labels exact amounts FRD-015. The new evidence is assigned to the reviewed Buy and refresh children under FRD-012/020.

| File | SHA-256 |
| --- | --- |
| `receipt.json` | `3ea405c832d7820046c90e655a4687ad208c78bad97f0dbb7ef55f5e1f910994` |
| `journeys.sha256`, 159 files | `42cd1336ce2a4b40064e95e0fc4f64db471c0319a4a4eb187c6d2fc9043e6a76` |
| `refusal-receipt.json` | `9fdd2ff1afdee54e9122d51e96ad61f562923734be1863ab78e9f36eeadce74c` |
| `refusals.sha256`, 159 files | `414363097b38eb5448c4a13cbeef9e37cd00a2f162ccc4227994e8ea6d21c899` |

## FRD-013/016 · Admin sign-in and class access

Before the fix, a challenge reporting elevated assurance followed by an unelevated session status waited on its own pending verification. The automated reproduction timed out waiting for the form. The existing status adapter now reads once inside that challenge. Both verification paths require a successful authenticated elevated result and valid CSRF value. Stale, unavailable or incomplete replies cannot open the class list.

The previous card could display provider text or describe an unknown reply as an invalid code. Known rejected codes now show “Enter a current six-digit code.” and return focus to the cleared input. A lost reply disables resubmission and focuses the return to Admin sign in. Cancellation clears visible enrollment material before logout. A failed exit warns the teacher to close the browser before sharing the device. No new endpoint, authentication method, storage or permission was added.

Source owners are `frontend/src/core/admin-mfa.js`, `api.js`, `login.js`, `login-account-enrollment.js`, `frontend/src/styles/admin-mfa.css` and `scripts/admin-mfa-browser-smoke.mjs`. The generated architecture inventory dropped one obsolete fallback marker. The first architecture and repository runs detected that change. WebKit visual inspection caught clipped mode tabs with a 128-character setup key. Preserving the tabs alone displaced the connection status. The final card also scales its logo during verification. Regression assertions cover the tabs, footer, key width, controls and focus.

Local Admin tests use the installed form with controlled HTTP replies. The staging configuration in the browser fixture does not constitute hosted evidence. The three widths above exercised stale and unavailable status, rejected setup, confirmed and unconfirmed exit, invalid code followed by a dropped response, return from session resume, missing CSRF value and confirmed access. The independent layout run captured 39 views including setup, code entry and both error states. Visible verification buttons and inputs measured at least 44 CSS pixels high. Capture masks cover the synthetic setup materials and account fields. Scanning a real QR code, minimum browser versions, physical assistive devices and hosted staff access remain unverified.

## Local checks on 99ecad925

The local evidence directory is `work/frd013-verified-return-dec16`. The SHA-256 of `verified.sha256` is `f9fbd1168e4ee650a3c9cb1b8b59a2ac444114d65d0958606e94074dbb3d1a7d`. It covers 39 masked captures, the visual driver and the measurements. No remote provider, paid service or production action was exercised.

- The installed Admin smoke passed one normal enrollment at 1280 × 900 and nine interruption or confirmation cases at each of three widths in Chromium. The separate Chromium and WebKit run repeated the 27 cases. Login surface, Player identity handoff, 30 recovery states and 15 combined sign-in and reset states passed.
- 92 auth, MFA, reset, template, proxy, storage and sign-in contracts passed. Local template comparison checked 13 templates per environment.
- Six runtime health tests, Player logout, 507 Admin V2 tests, architecture audit and repository `npm test` passed. Its one skipped PostgreSQL reservation case ran separately on a disposable database with all five fixture tests passing.
- Backend `typecheck:all`, `test:player-market-assets` (81 passed) and `smoke` passed.
- The first concurrent Player `verify` run stopped during the loan forecast suite with no assertion result. The focused `loans-lifecycle` run passed 31 tests. A fresh full `npm --prefix player-terminal run verify` passed at the same source without changes. Preserve both `player.log` and `player-retry.log` alongside the initial results. No cause was confirmed for the first interruption.

## Cross-role evidence and delivery

The [prior paired runs](market-estimates-and-admin-recovery-dec16.md) at `b7f695353edf1f8190a995555f4df2cca1300c8f` still cover a teacher changing a Player access code in three isolated classes, invalidation of both existing sessions, return to the same account and unaffected peer access. They also cover the independent graph update during an open sale review and 54 Overview checks. Those runs were not repeated on the staff sign-in change. DEP-27 still needs a durable operation receipt.

The local workspace preview `outputs/Econovaria-Market-Overview-99ecad925.html` contains 57 source-labelled browser captures. SHA-256 `96c95ba6437b9bb3349befd27f18671aa49f6c779e7997a52cffb6c889dc446c`. All 19 views per size decoded without page overflow and zoom worked. This is an offline review aid.

[Draft #1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) retains the approved sign-out correction at `e40ac279ca7bcd13ab65aef354f74c58c90eece2` with the previously recorded 52 successes and four skips. [Stock #1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) remains at `7c7e6dd27398ad0591a43962abf2a2859a9e32e3` and [Overview #1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) at `69685b8d510afcc19779351e36a15d1f4274b8a7`. All three remain drafts. At the check, GitHub returned no reviews or inline threads for #1143. Its nine changed files remain within the eleven allowed paths, including all four approved sign-out paths. The new staff changes are local only.

Main `6728998b9c7f68f5cbdf1cacc4af155401e236fd` passed its [build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406). The [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) is waiting on that separate source. Keep the current scheduler trigger and RP-07/09. No production work, deployment or exception was requested here.

Next, complete #1143 review and reconcile the existing Stock and Overview owners with each accepted main revision. Qualify both interfaces on the same admitted staging build. Independent follow-up covers class access lost between selection and Overview, and a replacement session while a Buy is outstanding.
