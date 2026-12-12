# FRD-214 Signed-in Staff News recovery after reload

The installed Staff sign-in form created an ordinary session through the existing signed local gateway and Web Session handler. A write before MFA returned 403 `staff_mfa_required` and created no recovery audit. Staff enrolled and verified a TOTP factor through the existing rendered MFA flow. The provider issued AAL2 and the browser kept the resulting HttpOnly session cookie. The same gateway required a session, valid CSRF, the Campaign permission and ownership of the requested class. [Web Session gateway](../../../../../scripts/econovaria-local-gateway.py) · [Staff session and MFA](../../../../../backend/supabase/functions/web-session-api/sessionActions.ts) · [Admin API scope](../../../../../backend/supabase/functions/admin-api/index.ts).

Staff opened a failed publication and reviewed the exact attempt. The browser fixture let the existing recovery operation commit, recorded its successful response and withheld only that response from the browser. The UI said the request was unconfirmed. The real worker claim advanced the command from attempt 3 to 4. After a full reload in the same tab, the live Staff session reloaded and a timeline search hid the original row. **Open saved recovery request** stayed available and **Check recovery receipt** read the original scoped result. It confirmed the recovery independently of publication and Player delivery. The drawer stayed open, no second write came from the browser, and Escape returned focus to the retained search when the confirmed request control retired. [News recovery route](../../../../../admin/v2/src/routes/news-events/NewsEventsRoute.js#L27) · [Recovery state owner](../../../../../admin/v2/src/routes/news-events/NewsEventsRecovery.js) · [Exact attempt and receipt authority](../../../../../backend/supabase/migrations/20261212102228_bound_campaign_effect_recovery_receipts.sql).

The authenticated read returned no receipt for a different class, request or effect. A direct repeat of the original request returned the original receipt and left one audit. A fresh request for a superseded reviewed attempt returned typed 409 and also left one audit. The app kept the original receipt timestamp in the semantic `datetime` attribute. The previous compact display showed its raw nonzero database offset. The updated display shows UTC and retains every fractional digit. Mounted checks cover +09:00 across a date boundary, -05:45 and UTC. [Receipt time presentation](../../../../../admin/v2/src/routes/news-events/NewsEventsRecoveryPanel.js#L72) · [Mounted offset cases](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs#L1342).

## Local environment and scope

The application and three existing Edge entrypoints were archived from `446a9d0ab6c09472269297fef1f0d0476f319d17` (tree `87b65e8c1454236102617e3dee7e21324392f19d`). The sole runtime overlay was News receipt panel blob `8ec78db624651b39eee518ba8634d6aff843cff0`, included in `3e41f0939`. PostgreSQL 17.6 and PostgREST 14.14 ran on loopback. The local project applied all 503 application migration files, substituting inert scheduler metadata for five unavailable extension declarations. The unchanged application handlers ran with the repository’s signed loopback gateway using its actual nonce, session, permissions and recovery owners.

The Docker socket was absent. The checksummed macOS release archive for the installed CLI’s GoTrue v2.190.0 contained a Linux executable. The official stable GoTrue v2.199.0 macOS binary ran genuine local password authentication, TOTP and session issuance against its own provider tables. The test supplied disposable accounts and failed publication state. It advanced the command with the existing worker claim and did not run publication or Player delivery. Protected role qualification, the managed authentication deployment and cleanup of the earlier named Docker project remain separate. [Native Auth release](https://github.com/supabase/auth/releases/tag/v2.199.0) · [Earlier gateway attempt](reopened-publication-retry.md#local-authenticated-admin-gateway) · [Docker health and filtered recovery](filtered-saved-recovery.md).

## Verification receipts

Chromium 147.0.7727.15 at 320×568 and WebKit 26.4 at 1024×540 passed the installed local sign-in, MFA, saved receipt, exact replay and scope controls. Focused Node checks passed 194 and Staff MFA Deno checks passed 6. The full installed News & Events Chromium smoke passed 39 checks. Both focused installed WebKit offset cases also passed. The two profiles recorded one recovery audit each, with four verified TOTP factors including the no-permission controls. The fixture stopped the disposable services and removed its database and private configuration.

| Artifact relative to `work/frd214-aal2-native/` | SHA-256 |
| --- | --- |
| `run.bCesYr/git-source.txt` | `f8eb35a650fec5518b85a5be094acd7f9c6d343651e30020d7b05e6d1596b37a` |
| `run.bCesYr/pinned-candidate.git-blobs` | `1cc9c3595874d26ed61f45e3315bb61fc1a3e4e3ac92644f578080ccfa6fbac0` |
| `run.bCesYr/fixture.sha256` | `8ba930ecf922298e890ae36d567353bb47d1a5e39ef01be67fdb34b131ddf9f8` |
| `run.bCesYr/proof-inputs.sha256` | `265eb9f5f1e394193be4b7367ad495c2aaaf376e6a4608ac7b45efb64899b65b` |
| `run.bCesYr/applied-files.txt` | `dbdf57378ec521a644be8f0f0470ee82d27875ab7cacd6b2bdd0dda494f826aa` |
| `run.bCesYr/provider-exclusions.txt` | `bf34a6bc55fd987d1a17c9199ba45070d34de0827f37036a5d42e25e9ca6912c` |
| `run.bCesYr/profile-1.json` | `80ca9c2ca4427b5fa60dd18698ea095849a496ac6cfddc7f435ec43ff6a2f136` |
| `run.bCesYr/profile-2.json` | `31fc7740be5f274ab1271ede47d48f4fe6636ffd0ae3d1da7222896d35ab3f3c` |
| `run.bCesYr/sql-facts.txt` | `1986435e913aebe80be7aa67e58b14c7aab3e54e5a10b9f4a7a292b595444a38` |
| `run.MOtOXo/chromium-diagnostic.png` | `5aafc0adbe6c55d9b3b43d9bb8b4cab58fb99e50c2eaf8ba4c9769af4ff8406d` |
| `run.bCesYr/chromium-confirmed-news-recovery.png` | `e4771da214b66d7bb54c11af1836496b81ead6fe319af58e3869756566dc9221` |
| `run.bCesYr/webkit-confirmed-news-recovery.png` | `0bc561bdf551decd0082b623d92f632276178d42d16461b979b0f751654f0273` |
| `run.bCesYr/shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| `focused-node-final.log` | `8119cc12f658483df587b809dea172b1f3c5911d34732b89eb127608e524ea31` |
| `focused-mfa.log` | `176ef118ba2b162e4740700d26266e51d3222346343169aa8abcbf896428caa2` |
| `official/admin-v2-news-events-browser-results.json` | `552aacf4c26226c2b6578a11f8553919e026c003b7ce027cb163ba5e266e3f11` |
| `official-webkit/admin-v2-news-events-browser-results.json` | `99852982959cb619ae6949d7bbadc8c77119820a159129026de994fd2e1fd9f7` |
