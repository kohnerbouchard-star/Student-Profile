# FRD-010 Isolated shared-controls candidate

The shared Admin and Player controls have a standalone local review candidate, `5dde89dc3a83bab8ec4e15c47e93d22dd590ffbf`, tree `d08e5bafd76fdba8b6d40d03898a47db4880760d`, based directly on main `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. It composes the shared freshness UI, the Admin and Player catalogue changes, the Attendance harness correction and a regenerated architecture inventory. The 51-path patch reconstructed the exact tree on main and passed the reverse check. The candidate includes the existing control changes independently of the wider redesign. [Admin catalogue](admin-controls.md) · [Player catalogue](player-controls.md).

## Rendered verification

- The [Admin catalogue runner](../../../../../scripts/admin-v2-control-catalogue-browser.mjs) passed Chromium desktop at 1366 × 768 and touch at 390 × 844. It verifies labeled actions, dense and normal controls, associated field errors, disclosure, keyboard tabs, pagination, and distinct loading, unavailable, stale and confirmed states.
- The existing disabled style reduced the temporary pending label to 55% opacity, even though it explains why the action is blocked. The [shared Admin stylesheet](../../../../../admin/v2/styles/components.css) keeps the busy label at full opacity while the button stays disabled and exposes `aria-busy`. The new browser assertion reproduced the old reading condition and passed after the correction. Both updated captures were inspected.
- Eighteen installed Player Market and review cases passed on desktop and mobile Chromium. The independent four-size Market check verified search and Escape return focus, keyboard chart range, disabled invalid Buy, field-linked Sell errors and their removal, and long bilingual list rows. At 320 × 568, the list scrollport was 640 px with 704 px of content and the document width was 320 px. At 1024 × 540, the row metadata ended 27.94 px before the row boundary.
- Native 200% Chromium zoom was rechecked on the final source. The same 1440 × 900 window moved from a 1440 × 813 CSS viewport to 720 × 406 with device pixel ratio two. Admin Overview Refresh and Player Market Search assets had visible keyboard focus and passed hit testing. Their CSS target heights were 40 px and 44 px. This result covers those two controls.

## Exact receipts and readiness

| Local receipt | SHA-256 |
| --- | --- |
| Standalone shared controls patch | `b9272afc7b3278a3f1225efd7b57ab5562335189b220a9c367e65a49aa4c42b0` |
| Repository suite | `55f9523f482046b444642502c2eb4ce1fe275ba16edd09551e11a10047adf7c6` |
| Admin suite | `480aa1e5e8f73e56602edf02d5785b9e736c3d60802632ee6b2669097737fdaf` |
| Player source verification | `f41c85ce7f8759dcaf6cc5a17a6acc52836db02412f32ce6065f5c57a1ba9cd8` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `3e2e0d194c0ab5d639eab35844ca0eff5e3cecc317386f83470e4506ae7e4e1f` |
| Earlier busy-button result | `47b6347c7f75fe08187b21ee92d024ae9cc746c55b7ca247fa6f792041279805` |
| Admin catalogue result | `b75bc5b3d5e27a5e67efb1a31095f17634094d19a6b649b255` |
| Installed Player cases | `6158ccaabfecd0d8718cf888802500e3ca340300d878f1e36a2756834624ae4f` |
| Four-size Player Market result | `f32624bc023c8483a2b3352dd993bd88acd248c9f033186043d68fa6c1088781` |
| Final native zoom result | `397dc6ec6ff3252b878909622469592e6f440f66885f2d609b0472a6f691e37f` |

All browser inputs were synthetic. FRD-003 and FRD-004 retain their existing foundations candidate and publication gate. The standalone control candidate awaits its own GitHub review and required checks. FRD-011 retains broader layout coverage. FRD-310 and FRD-311 retain the complete classroom accessibility and visual matrices.
