# Class entry and Buy handoff

16 December 2026, Asia/Seoul. Local work on `feat/econovaria-frontend-redesign-freshness-20261210`. [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Prior checkpoint](../frd-016/verified-buy-and-staff-verification-dec16.md) · [Classroom evidence](../frd-016/market-estimates-and-admin-recovery-dec16.md).

## Source and limits

| Evidence | Commit | Tree |
| --- | --- | --- |
| Previous checkpoint | `487b98499daccda6b50d5605dfd540699f1f661e` | `6fcc09ac85b3731fb743253daa8263a979c0375b` |
| Player regression cases | `267044fef9fa8809d45d525f757347c92ff51529` | `17b65da4924aa3057eed426d7a47bf164125232a` |
| Class validation and isolated database handoff | `0c66d29dda817dcfe5a156425f9d5da82b5f1e82` | `8694b16e4e4a6cbc5de8d41c3e5080adacf108a9` |
| Confirmed exit and final integrated browser checks | `890b3cab95ae922a1c574d8d7a129323af5e9f82` | `4bf4367c1fcedcbf8b76240c68ec292d3d7a0256` |

Applied the [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) at blob `f7312441f3d95979e677751abe0afaf23b68e28d` and [execution instructions](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) at `bd8937e2ca7628888df12067293c213eb08afe44`. The registration in [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) is merged. Preserve the advanced working ledger. FRD-012/013/016/020 remain IN_PROGRESS. FRD-200 receives evidence only.

## FRD-013/016 · Admin Overview

The browser reproduced a wrong-class opening on the previous checkpoint. `selectGame` in `backend/supabase/functions/admin-api/common.ts` may choose a fallback game. The existing bootstrap response already identifies the active game. The Admin session manager returns that ID only for the current refresh. The V2 entry point requires the same selection before and after the read, current membership and an exact active game. It opens no dashboard on mismatch. The existing two-class fixture now echoes the requested active game. The older sign-in status response cannot start verification after a mode change.

Two earlier full runs caught a competing login-only helper loading during a V2 redirect. A failed logout also reproduced a false success. V2 now uses its native session owner. The drawer and list clear local access, require a successful acknowledgement and prevent immediate automatic return. A 502 or a successful response with an empty object leaves a warning about sharing the device. Only a confirmed response shows “You’ve signed out of Admin.” Browser checks cannot certify server-side revocation.

- `scripts/admin-v2-class-entry-browser-smoke.mjs` passed 13 cases at each of 320 × 568 and 1366 × 768 in Chromium 147.0.7727.15 and 768 × 1024 in WebKit 26.4. Controlled HTTP covered the correct class, substituted game, removal, change in flight, expiry, denial, outage, two retired login replies and four exit outcomes.
- Enter opened a game. The denial action returned to the chooser. Focus reached the first available game, create button or email as applicable. The error view distinguished a retryable check from denied access. A long class name wrapped. Visible chooser buttons measured at least 44 px tall. The footer stayed inside the panel. The test rejected leaked fixture details, unexpected writes and premature dashboard reads.
- `scripts/admin-v2-browser-smoke.mjs` reported 54 checks, eight expected legacy exceptions, zero failures and 26 captures. Existing session manager, resilience, explicit mount, MFA, login surface and Player identity handoff smoke tests passed. The MFA run included 27 cases. The 97 targeted Node contracts passed. The email configuration check rendered 13 templates per configuration locally.
- Local records live under `work/frd013-class-return-dec16`. SHA-256 of `verified.sha256` for 45 Admin images is `1a34c08576bbcdcb6ea5f94f6f94c455e7c61bd3f64f8720ef830d85d269fd40`. Earlier reproductions are under `work/frd013-entry-dec16`.

## FRD-012/020 · Player Market

The installed Market ran 18 controlled cases from `player-terminal/tests/browser/player-market-value-meaning.spec.mjs` at the same three sizes. Recorded price and chart updates preserved the open Sale, its terms and focus. Separate cases retired old reviews and delivered either a successful Buy reply or a denial after another class took over. The new student retained quantity 7 and the current session. No previous receipt, denial, sign-out, duplicate order or previous class details appeared.

The database run used programmatic focus. On tablet that alone left the input below the visible area. A separate six-case local interaction check tapped on phone and tablet and clicked on laptop, changed the default quantity to 7 and checked viewport intersection and center hit testing before and after both responses. All six passed. The first scratch run resolved its runtime path incorrectly. A typing trial appended 7 to the existing 1. The corrected test explicitly replaced the value. Local `touch.spec.mjs` SHA-256 is `29eeffdc4a5cc0d65ebdd19c57931f65b3a2fb8b59865557ec3c2dd81bcd93c4`.

### Isolated settlement

The installed source at `0c66d29dd` verified 3,131 Git blobs against the snapshot. The later exit change includes a shared runtime configuration guard for Admin. Keep these database results tied to the earlier snapshot. PostgreSQL 17.6, PostgREST 14.14 and Deno 2.9.3 ran locally with 510 migrations, five provider-specific statement exclusions, an inactive scheduler, controlled time and synthetic identity and session handoff. The Stock handlers and database executed the trade.

1. The wrong-price control produced no business change. For the valid Buy the browser posted one quote and one settlement. Hold the successful reply after the commit.
2. At tick 42 the original student bought 0.0001 ARC at ELD 999999999999.9997. One trade and one debit took checking from ELD 100000001 to ELD 1. The ledger balanced.
3. Change the fixture principal and emit the existing session-ready event. The second class returned ALIEN at ELD 13 and its own ARC at ELD 71.43. The first attempt expected only ALIEN. Checking the seed revealed the second listing. Both names and exact prices are now asserted.
4. Release the held reply. The database observations before and after release matched byte for byte. Peer and second-class balances were unchanged. These runs verify the resulting UI and database state without assuming a particular transport cancellation path.

Local runs in `work/frd020-native-transfer-dec16` were `run.eK5PMD`, `run.LElrJK` and `run.o0sEdz` in phone, tablet and laptop order. All verified the same input manifest `b9af6a678c33f3c7da208211668e621bebc91fd40741be337a8c8dd65bf56d5d`. The 72-file `transfer.sha256` digest is `5e4377877eeea5fa5507c63c1af0b94a83d1676192b2f3580704f8c01688fc64`.

### Cross-role and text acceptance

The earlier isolated teacher action at `b7f695353edf1f8190a995555f4df2cca1300c8f` replaced a Player access code. The prior sessions and old code stopped working. The replacement restored the same account without interrupting a classmate. Keep DEP-27 open for the operation receipt. The local gallery `outputs/Econovaria-Class-Entry-Market-890b3cab9.html` preserves these earlier captures separately. All 54 views and zoom controls passed at their three widths. SHA-256 is `57a86e6a22780cd86038f62523be6b776d57bed241c28659e14fa66d9deaa05a`.

Reviewed the long game name, chooser recovery, denied access, shared-device warning, quantity and focus in rendered views. The teacher gets an action suited to the failure and the student sees only their own order. Complete the multi-page chooser, unavailable game list and hosted wording checks before closing. Physical hardware, school browser versions, assistive technology and managed-device policies remain unqualified.

## Checks and review order

Local `npm test`, `npm run audit:architecture`, 508 Admin tests, Player verify and logout, six runtime contracts, backend typecheck, 81 Stock tests and backend smoke passed. The repository suite skipped one PostgreSQL reservation check. The separate disposable database suite passed all five including that scenario. These local checks do not authorize deployment.

Fetched main `6728998b9c7f68f5cbdf1cacc4af155401e236fd`. The integration branch has its own history. The three drafts retain their separate scopes.

1. [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) at `e40ac279ca7bcd13ab65aef354f74c58c90eece2` contains current main. The nine changed files passed the locked path verifier. All 21 selected contracts passed again on that checkout. GitHub reported no separately marked required checks. Checked the review manifest directly. [Player verification](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49680316871/job/153027547623) passed including the trusted-IP and secret-provision boundary tests, read resilience and browser run. [Repository Quality, CodeQL and connected Roster](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143/checks) also succeeded. Of 56 results, 52 succeeded and four skipped (FX temporal, two SQL workflows and Supabase Preview). No submitted review. [CONTRIBUTING](../../../../../CONTRIBUTING.md) requires keeping the draft until applicable checks and live or staging gates are satisfied. The [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was waiting on main. Even success there would cover main only. No matching hosted redesign evidence.
2. Preserve [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) at `7c7e6dd27398ad0591a43962abf2a2859a9e32e3` before the dependent exact-price client. Keep the Player regression commit with that client. Its test file is absent on the Overview draft.
3. Keep [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) at `69685b8d510afcc19779351e36a15d1f4274b8a7` separate. The local delta alone depends on earlier enrollment, login and two-class browser changes. Prepared a 14-file Admin follow-up for the existing owner. It ports the class and exit logic onto #1145 with only #1143’s login file overlaid. It excludes unrelated sign-in changes and the later two-class fixture absent on #1145. The first extracted fixture omitted a shared Store media module. Restoring the unchanged owner module resolved the load failure. The package passed all 39 browser cases and six account, storage and trusted-types tests. Applying the patch in a temporary index reproduced tree `6072c7fcfaac1307b747ba0804b41da85b419b65` from `2b4e0dce80384756e8a37a91e3f65ed7f901bb9c`. Local `outputs/Econovaria-Admin-entry-followup.patch` SHA-256 is `786f9e594c4aa6127467ea98f297647bd2b93eb6469380b7ad3c46b3ee756912`. This is a source rehearsal. Reconcile the accepted base and scope, renew the connected pin and run the complete gates on the actual candidate before submission.

Next independent checks cover keyboard return across chooser pages and a pending Sale across a class change. No new remote changes, release trigger edits, merge, standalone deployment or production action.
