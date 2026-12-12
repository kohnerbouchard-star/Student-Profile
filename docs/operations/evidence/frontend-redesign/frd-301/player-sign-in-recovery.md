# FRD-100/301 Player sign-in recovery

The installed login form now names **Game Code**, **Player ID or card**, and **Access Code** separately. An invalid credential combination asks the Player to check those fields. A throttled request uses the existing countdown, a network interruption asks the Player to check their connection, a failed session check asks them to try again, and an inactive session asks them to sign in again. The old **Your Player session could not be loaded.** fallback and raw session check message are replaced by **We couldn’t sign you in. Try again.** The successful path reports sign-in only after the existing session check confirms it. [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md#line-by-line-source-pass) · [Login form](../../../../../index.html#L116) · [Existing login owner](../../../../../frontend/src/core/login.js#L192).

The status region exposes the result as a single message. After the pending form controls unlock, a dropped focus returns to the submit button. If focus stays in the form, the button scrolls into view while the editing field keeps focus. Both compact browser profiles kept the message and submit button in view. An interrupted or inactive session check called the existing sign-out endpoint once, then left the Player at the form. [Browser session API](../../../../../frontend/src/core/api.js#L183) · [Source regression](../../../../../scripts/login-storage-allowlist.test.mjs#L37).

Commit `3160d16d13db5963ea0616ee2f453507fb96af77` passed 44 focused source tests and ten mounted cases. The mounted test exercised Chromium 147.0.7727.15 at 320 × 568 with touch and WebKit 26.4 at 1024 × 540 with keyboard submission. Both ran the installed pages and current message, request, focus and countdown owners. The endpoint replies were controlled, covering invalid credentials, a timed pause, a lost connection, a failed session check and an inactive session. The compact captures were visually inspected.

The separate ordinary-entry project `econovaria-frd100-entry-bikuou` applied all 503 migrations at baseline `c6873e40fd28ddc34803213990e7007d858c4889`. Docker lost its engine socket and the remaining loopback database and gateway listeners returned no response before the credential setup ran. The prepared local bridge typechecked against the pinned Edge imports and will use the existing roster command and Player session handlers. Ordinary live enrollment and sign-in, return, expiry and class change remain required. Cleanup of the named project needs a responsive Docker engine. [Previous environment-neutral recovery](environment-neutral-recovery.md) · [Local database replay](../frd-400/local-database-replay.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd100-ordinary-entry/login-source.log` | `a68a40e5a403e97c4f34793103f617da0c8301ea72555266fec9ab53f68199e3` |
| `frd100-ordinary-entry/browser.log` | `316f3f56031ef0654e94c50864d5428abf48ba21bb1fdf607c67dcde845d0bf9` |
| `frd100-ordinary-entry/rendered.json` | `e8cde65e095416f494b86e435dc58d83b096dd4dcf369d4d7444980a734ada88` |
| `frd100-ordinary-entry/player-sign-in-source.git-blobs` | `9283d1ca2061f14517b4ee049aca50ad981196a357a35db8db3c5bbc4e7503cf` |
| `frd100-ordinary-entry/chromium-bootstrap.png` | `18d057950785f3d4c896b5b8a70f290d7a1bfec2f8b3a9a7841cb4546c7ad085` |
| `frd100-ordinary-entry/webkit-credentials.png` | `745f83511eda0b3d4b3492a784670975d48def40e54647afbf1c5f8c25dea33d` |
| `frd100-ordinary-entry/replay.BikUOu/applied-migration-versions.txt` | `e072751bfcd18b4fee9952d51656cc76922a87aa9b6473d4376095c7bd2b560f` |
| `frd100-ordinary-entry/replay.BikUOu/status-stderr.log` | `57dabd0a16d8a3a6e011cde2e5a6a2b9a558e85ebfed54747aa68ba0a4df54b2` |
| `frd100-ordinary-entry/serve.ts` | `30734f4c21a85c04d07f8a667069ed897a44e45a95288ab2685a2896389a1d8e` |
| `frd100-ordinary-entry/bridge-check.log` | `772349d1b8dc751ac156d71a80d1bedcd23a8548942b957f5ff459c116cd0e72` |
