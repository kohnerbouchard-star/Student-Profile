# FRD-100/115/301 Ordinary Player sign-in and Account

The installed login and terminal were served from immutable source `c47a7bc62b95159522afda1b42be787256fa5780`, tree `1639da63b2eebe245e833c6dee486f27abb66bb4`. Native PostgreSQL 17.6 and PostgREST 14.14 loaded the 503 application migrations from tree `1f428bb129f93d57a4e06cb34654024bc1f88e3c`. The fixture supplied the minimum provider schema and inert scheduler metadata. Its five unavailable `pg_cron` and `pg_net` declarations were omitted. The two synthetic classes had settings and seeded Campaign definitions before becoming joinable. The normal readiness and country-assignment routines ran. The existing Staff create operation issued the two account credentials in the database. [Staff create operation](../../../../../backend/src/domains/players/application/createPlayerForAuthorizedStaff.ts#L70) · [Player credential handler](../../../../../backend/src/domains/players/api/playerLoginHttpHandler.ts#L58).

Chromium 147.0.7727.15 at 320 × 568 and WebKit 26.4 at 1024 × 540 signed in through the real Player BFF, saw the installed Dashboard and opened **Your account**. Both classes use the same visible Player card and different scoped credentials. The other class’s request with the wrong Access Code returned 401 without a session. The valid sign-in used the actual stored credential, login and request throttles and HttpOnly session. The app showed the signed-in class and the assigned country and capital from the same stored country record. The browser saw neither raw Player or class UUIDs in the session response nor the opaque session token. [Player web-session routes](../../../../../backend/supabase/functions/player-web-session-api/runtime.ts) · [Account presentation](../../../../../player-terminal/src/pages/profile-page.js#L22).

An ordinary page reload kept the original class. Explicit sign-out removed the cookie and browser session state. A fresh sign-in with the original class credential worked again, and the fixture then advanced that stored session past expiry. The actual guarded read returned 401 and the app returned to sign-in with the explanation and button visible and Game Code focused. In the same tab the second class’s sign-in showed only the second roster identity and class. Its final sign-out completed. SQL confirmed two versioned credentials and no active unexpired sessions. The test inspected the first Account and expired-entry captures from both browsers and removed the native processes, database, and temporary credentials. [Existing expiry and entry feedback](../../../../../frontend/src/core/login.js#L407).

The baseline connected run showed **Unassigned** when the database had already assigned the Player a country. The session read now returns public country code, name and capital through the existing scoped assignment and currency owner. The Account screen shows a confirmed absence separately from an unavailable assignment. It uses the existing public card, hides the blank Game Code field and keeps a single connection indicator in the shell. The backend privacy, class-day Attendance and currency tests passed all 41 cases. The maintained Account and skeleton browser set passed 12 cases with two intentional profile skips. Mac WebKit uses its keyboard traversal convention. Its fixture checks the HttpOnly cookie in the browser store, and the native connected case separately confirms the actual cookie, scoped server request and expiry. [Session projection](../../../../../backend/src/domains/players/api/playerSessionBootstrapHttpHandler.ts#L46) · [Player read model](../../../../../player-terminal/src/api/read-model.js#L185) · [Earlier installed sign-in recovery](player-sign-in-recovery.md).

The same browser journey passed on joined source `e0f9b0d34ff3faf576e9c2c56bd6eec3b810ee65`, tree `7ef37a41292d9c85a35ca779a8fd8d3e7fc53221`. Both engines kept the original Account on reload, signed out and returned, handled the real expiry, then opened the second class in the same tab. The two Accounts matched different database assignments, Thaloris and Xalvoria. The final sign-out and native teardown passed.

This verifies ordinary entry, return, Account, expiry and class isolation locally. Protected classroom sign-in, physical scanning and the connected required-arrival action still need acceptance. Staff browser creation with the same resulting native login is recorded separately. [Installed Staff enrollment](../frd-202/connected-roster-creation.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd100-ordinary-entry-native/country-red.log` | `b9aa155cf2f99cdfe1f87684665760e3ab1907ad808ef3a891fd863d75bd0557` |
| `frd100-ordinary-entry-native/country-green.log` | `f38993546b8c21e84de66c9bd8239603bc5cebbd49ad108d28392815439c332a` |
| `frd100-ordinary-entry-native/profile-browser.log` | `e8c8bf5f0611e14f5e2606de34491cfd6ed14b24cd9db5654aa4ca088ccc8d07` |
| `frd100-ordinary-entry-native/session-expiry-final.log` | `9f4e2a1d5d2970bf34ec40101bc422206220befe9501fa2635999c08746bd69e` |
| `frd100-ordinary-entry-native/run.EpNjZb/git-source.txt` | `0b198d0384edb9603a13f53be95c1a0466f45ce5a91127209a536013713efd6f` |
| `frd100-ordinary-entry-native/run.EpNjZb/provider-exclusions.txt` | `bf34a6bc55fd987d1a17c9199ba45070d34de0827f37036a5d42e25e9ca6912c` |
| `frd100-ordinary-entry-native/run.EpNjZb/applied-files.txt` | `dbdf57378ec521a644be8f0f0470ee82d27875ab7cacd6b2bdd0dda494f826aa` |
| `frd100-ordinary-entry-native/run.EpNjZb/chromium-result.json` | `f5828f9d161944cd15a7d4eb94e28b4b32872ca6ab7dc5c5c86cae63358aea2e` |
| `frd100-ordinary-entry-native/run.EpNjZb/webkit-result.json` | `a07cbb1dc9802fac76781f0323a9eac679baee5ee728436306d4af6f01bd4b03` |
| `frd100-ordinary-entry-native/run.EpNjZb/postconditions.txt` | `e1cd33c0ed835a214266634920c3f80d66ee561472ce7155789039136d7ba2aa` |
| `frd100-ordinary-entry-native/run.EpNjZb/chromium-first-profile.png` | `7da82808f72adf052ce037a1fed2e4612ff5c57181f0ce4c3e1501de7ddaf6fa` |
| `frd100-ordinary-entry-native/run.EpNjZb/webkit-first-profile.png` | `e0026ea0bae80dd49bbc67d3561ba9cf7368939fbe5cd60fb295bf130785869a` |
| `frd100-ordinary-entry-native/run.EpNjZb/chromium-expired.png` | `56fcd6589968eb73bd476676fdfeb97a042d24c6ff268f54799aebc5000f67d4` |
| `frd100-ordinary-entry-native/run.EpNjZb/shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| `frd100-ordinary-entry-native/joined-final.log` | `1f192d0de9c3e7652cc542aa3b496facee8e85293bb4db1401d86c99c3839d89` |
| `frd100-ordinary-entry-native/run.UufAdV/git-source.txt` | `64be9c766a695526fc136b603d479c612e9bbd06ea641bfc40d7cf236178e98b` |
| `frd100-ordinary-entry-native/run.UufAdV/chromium-result.json` | `19d8c93cc782a738530b2607e7b94c59afa93cb784b68e44c6efd1731323bae1` |
| `frd100-ordinary-entry-native/run.UufAdV/webkit-result.json` | `536b1ea0f651a21fecf8e765c2cdf86aacc2b313e99ab7dfa2dce524e981daeb` |
| `frd100-ordinary-entry-native/run.UufAdV/postconditions.txt` | `9d98d90ed0118a76e2f39aafe5e4221d509eef5b45181980ee80d4ad1c85c570` |
| `frd100-ordinary-entry-native/run.UufAdV/shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
