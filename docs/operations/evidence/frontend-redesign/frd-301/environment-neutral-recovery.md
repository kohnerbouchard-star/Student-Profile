# FRD-301 Environment-neutral account recovery and confirmation

The immutable frontend check previously rejected the password recovery, reset and account verification pages because they hardcoded hosted project IDs. The pages now use the existing same-origin server to approve hosted project routing. Direct reset uses the approved deployment's configured project and sends the fields accepted by that Edge handler. An explicit link project must match the verified response. On the direct path it must match the validated runtime project. Ambiguous project references stop before any credentials are sent. The hosted server's project allowlist, password and grant checks, and MFA requirements remain authoritative. [Recovery entry](../../../../../auth/recovery-start.js) · [Reset](../../../../../auth/reset-password.js) · [Account confirmation](../../../../../auth/security-review.js) · [Same-origin handler](../../../../../api/password-reset.js).

The UI text audit now has mounted coverage for **Reset your password**, fixed text for invalid or expired links and incomplete security updates, and an unconfirmed password result that requests administrator help. Signup confirmation and magic-link verification each describe the correct action. The update reports password and session completion only after the supported success fields are confirmed. The interface uses fixed local text for provider and URL error states.

The seven source and test files match `9ba9f4e6886dfe108b5c041eb04686c67a0a9a30`, tree `c1b022d3ddd668b65d99b92d98675af4fd7fae18`. All 37 focused source checks, 117 compatibility checks, the email template check and the actual five-root frontend neutrality check passed. In Chromium and WebKit, all four installed cases passed over the 320 × 568 and 1024 × 540 profiles. With local synthetic provider responses, the tests used the actual same-origin handler for hosted-style recovery, the approved two-project system flow, and the actual runtime validator with a strict local direct-host responder. The installed WebKit engine used the compatible Player Playwright driver. The protected browser journey with the intended hosted recovery configuration remains open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd400-neutral-recovery/source-sha256.txt` | `e667f63a0b3e9b06d7b824a6d6308a35c3a5f7ccf1e143a0919b9c370b4b1383` |
| `frd400-neutral-recovery/source-tests.log` | `7056ffcb1668602e5a65b60f89bf83b58742dfd285703e400ebdbc7e763f37b9` |
| `frd400-neutral-recovery/compatibility-tests.log` | `850f5334ba52e935acd5b7022b909bb3f01e1e6c304c9354d45c80b15fbc5ea2` |
| `frd400-neutral-recovery/neutrality.json` | `811181d6d7728128f75e0371b7ba7deb5c28b48daad6a33f801d31baca583817` |
| `frd400-neutral-recovery/chromium.log` | `d155e20d97cb567f91dd898679009c46c206d67575d9ff6ceeca9a6157155f22` |
| `frd400-neutral-recovery/webkit-player-runner.log` | `3220f21e0b2fe4496d42e6ef0ed02d65e8b01ddd8ca1febd457b66a29c90e200` |
| `frd400-neutral-recovery/receipts-sha256.txt` | `af9404cd8c4c39298ef1c52a591986d4b4a3e6254f55cddefe188d9f05dd12aa` |
