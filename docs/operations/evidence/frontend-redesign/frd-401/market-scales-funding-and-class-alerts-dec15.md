# Market scales, funding and class alerts

15 December 2026 · FRD-012/013/014/015/020 · bounded checks for FRD-023/024/104/201/303/310 · local evidence for FRD-400/401

The master retains 82 tasks and six verified completions. This checkpoint advances both installed apps. Hosted acceptance remains open. The [previous checkpoint](selected-prices-and-class-actions-dec15.md) records the release transition and the earlier paired build.

## Player

- The plotted observations supply the price bounds and first and last UTC labels. A flat range displays one price. The chart distinguishes adjacent decimal values even if both would round to the same JavaScript number. Labels move beneath narrow plots and long values stay readable. The recorded-price inspector, selected range and review remain mounted.
- In each isolated database run, the ARC listing, chart and range labels moved from ELD 8.125 to ELD 8.25 as observation 33 arrived. The last 24 points moved from ELD 7.9349–8.125 to ELD 7.938–8.25. The two-share review retained ELD 16.25, the funding choice, quote key and confirmation focus. The server rejected the stale quote without changing the account. One new ELD 16.50 purchase left ELD 983.50 and two shares. Closing during delivery kept the receipt accessible and sales waited for refreshed holdings.
- A separate split purchase used ELD and NRC accounts. Selling one share credited ELD 8.13 once. Replaying the original key after the tick changed produced no second effect. Local browser fault injection separately removed the conversion rate and altered the last of 18 decimal places in a settlement. Both clients prevented review without a rate and kept the mismatched result unconfirmed. Retrying the same key recovered the original receipt with one refresh.
- The directory honors its own 40-second retry window even when the dashboard succeeds. In the controlled browser clock test the chart continued updating, the last-loaded warning stayed visible and the directory read resumed once after expiry. Private subscription admission and reconnect remain DEP-11.

## Admin and the Player result

- Class alerts distinguish a real zero, a partial list, missing details, lost access and stale results. Reopening a scrolled drawer exposes the warning and retry. Focus follows the same application across reordering. Each repeated review button announces its position and has the original submission time as its description.
- Starting with 32 students and two in-class alerts, a teacher followed one review link and approved ECO 200. The intended Player saw the loan and repaid ECO 20. Database and app keys and currency matched. One approval, one disbursement and one payment left ECO 180 outstanding and ECO 10,180 in checking. One other application in this class and one in another remained pending. The remaining submission time was unchanged.
- The paired build exposed an existing count badge overlap. The later stylesheet revision `055dfebde257c1bcbbddeb453a3f1a7e19357732` puts the count beside the bell. The fixture first reproduced nine overlaps in 18 cases. All 18 passed afterward with at least 4 CSS pixels of space at 320, 768 and 1366 px, 100% and 200% text, and counts of 1, 31 and 103. The gallery labels the later top bars separately.

## Source and verification

| Scope | Exact source and evidence |
| --- | --- |
| Integration | `feat/econovaria-frontend-redesign-freshness-20261210` from `300ed3cc03de62a4f3633a660b5a07841db9f40e`. Notifications `4dd59de21835cf7c7b148157f02ebd4fd788aad7`, waits `558486d59bc569dd9e473833395e13079b1426df`, funding `8c337e26f7261e8e44d19bf517b629a63f3d4d45`, axes `4d64cc8021fd8fe1c6e488777cd9119b455db64a`, inventory `95bf61294cf3930bef817252d7a35ff3bb62a1d1`, then the badge revision above. The separate decimal client is `fix/player-stock-decimal-transport-client-20261213` at `b045db654070363c811d0ec5b07b9391e3188c6d`. |
| Paired proof | Main `c27dd79a893afc4342c93ddbd6dfd7a3c285f19e` plus the previous paired source `b6df5b11487ea0303f14eb03867f8a2350bf5166` and these scoped changes produced local `b56c99c59f02ac804bc9255e6ab00a801e704fd0`, tree `41408c7628cf5d6652a990399681ab6714ef0962`. Admin `bc43945c49bef2e418d79c78fe2dd7522b7dedfa`, Player `c07db94870fb13ccdac67acf3e3a320e11470e2b`. Backend, auth, API, workflows and release configuration unchanged from the previous paired source. |
| Isolated Player review | The previous 24 paths plus nine new paths form a 33-file patch on #1143. Tree `8028687dcc77ca3f2a01409e2a5a574529371b3b` passed 120 mounted tests and 35 focused Node checks. It excludes the separate Loans changes. |
| Isolated Admin review | Five paths on #1145, tree `59c0f59eb07af7622bd1924a27e6a85c7488f58e`, Admin `bd3e1a789cfd134e71e9337ca181ad7718302a76`. All 22 mounted scenarios passed with the badge fix on the complete export. Both review patches applied and reversed cleanly. The existing drafts exclude these follow-ups. |

The paired proof passed `npm test`, 399 Admin checks, Player verification, 22 mounted Admin lifecycle cases, four leaderboard profiles, 120 mounted Player cases and three additional chart layout cases. The default suite skipped the opt-in PostgreSQL reservation test. Its separate isolated run passed all five cases. Also passed migration audit, replay lint, scheduler contract, secret scan, 5,304 connected Roster inputs, backend typecheck including 28 Edge roots, and backend smoke. The canonical CLI performed local validation and candidate generation only. Independent hashing matched 996 web and 1,404 Edge files, with 22 functions in the release manifest.

The nine database journeys used PostgreSQL 17.6, PostgREST 14.14, local API handlers, controlled time and 476 migration files per run with five documented provider statements excluded. Market used Chromium 320×568 and 1440×900 and WebKit 768×1024. The class journey used Chromium 320×568 and WebKit 820×1180 and 1366×768. The gallery and its 86 images were checked at three widths. These are browser viewports with synthetic users. Physical devices, speech output and provider sign-in still require qualification.

Development checks passed 92 architecture cases, Player verification, 468 Admin tests and 60 Market browser cases. The [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) blob `f7312441f3d95979e677751abe0afaf23b68e28d` informed the rendered range, alert, unavailable, stale, unconfirmed and recovery text. Full route and hosted copy acceptance remain open. One broader development run was 20/21. The WebKit Banking quote test at `player-terminal/tests/browser/player-background-freshness.spec.mjs:160` also failed on unchanged `300ed3cc0` before refresh. Track the initially disabled currency selection with Banking. No Banking change is included.

Early attempts caught an oversized Overview route, a mismatched top bar label, obsolete receipt wording, ambiguous selectors and a partial browser export. The final tests target the notification owner and announced receipt status. Local storage interrupted one browser run and one database initialization. The affected tests were rerun after reclaiming disposable checkout space. The badge unit run was also repeated serially and normally.

## Hosted status and next action


At 11:17 KST, all three branches were open drafts against `c27dd79a`. GitHub showed these completed workflow runs on the existing heads. Each also had one skip for the FX Temporal Cutover workflow restricted to #1005. The new patches are local.

| Existing draft | Head | Passed workflows |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) | `c16b3d4f3b718146aa296a403fe8c31427bba861` | 22 |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) | `f95ec508bf002eaf2f0c79ca6e6c83a2ea160abf` | 14 |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) | `73caa4466533e658213780bd5dfe10cc1734cefc` | 24 |

On #1143 a local Supabase upstream reset led to a failed dashboard read in [the initial multiplayer run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49439398468/job/152184629238#step:23:2124). The [same-commit rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49439398468/job/152199136032) passed including the connected trade and 30/40 Player load profiles. No checks or gates were changed.

The staging project returned zero deployments matching main, the three draft heads or the paired proof. The [protected job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114/job/152179540483) remains waiting on main and predates these changes. The release owner must complete [RP-07/09 first-main qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/c27dd79a893afc4342c93ddbd6dfd7a3c285f19e/docs/operations/release-pipeline.md#L76-L89), including the purge scheduler, traffic controller, protected identities, provider bindings and independent recovery evidence. Preserve the current trigger. No release, production or scheduler mutation was made.

Next, review the five-file notification follow-up separately from #1145 and the 33-file Market follow-up after #1143 and #1144. Each new source needs its own scope and connected Roster pin. Build and verify a new immutable integrated source for staging. No local result qualifies a different commit.

## Local records

Under `work/frd020-classroom-dec15/`, open `classroom-review.html` or extract `econovaria-classroom-review.zip` and open `index.html`. The Git bundle requires the recorded main base. The 260-file checkpoint includes the three separate journey manifests, the local release manifest, suite logs, CI and staging observations, and both review patches. All four checksum lists were verified.

| Record | SHA-256 |
| --- | --- |
| `market-notices.bundle` | `64bc943004b93ce74f8398aef7fe8433fb15c499965d68ddf60b24c31a6f94fe` |
| `market-review.patch` | `0d372b51b528b56259dccacba29c8c3b31c48a088b3ad37b9d11c95ba4d9d840` |
| `admin-review.patch` | `ec8b844a7f32aac7714c6a94eda695d7dc4b56dddf41713463fc6df42698cde8` |
| `checkpoint.sha256` | `0449c85be3f04d36b20cbef91b1b2a1a5fe61e5056f753fad5671aa772ef7ac7` |
