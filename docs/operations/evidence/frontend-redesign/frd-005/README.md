# FRD-005 browser and visual baseline

Recorded 10 December 2026 (Asia/Seoul) on source `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. The source was extracted with `git archive` into an isolated directory. The browser exercised the actual frontend modules with the repository's synthetic fixtures. Local fixture outcomes do not qualify connected actions, staging or release.

## Browser checks

Node 22.23.1, npm 10.9.8 and macOS 26.5.1 (25F80, arm64). Root and Player used their own lockfiles with `npm ci --offline --no-audit --no-fund`. Both pinned headless Chromium executables were already cached. Launch under the default macOS command sandbox failed at the OS Mach bootstrap permission check. A locally approved native browser launch outside that sandbox succeeded for both pins.

| Surface | Checks and evidence |
| --- | --- |
| Admin | `ADMIN_V2_EVIDENCE_DIR="$evidence/admin" npm run test:admin-v2:browser` with root Playwright 1.65.1 and Chromium 159.0.8154.6 (revision 1255). Exit 0, 35 passing checks, eight expected legacy-contract exceptions, 12 screenshots. The Overview fixture exercises a 32-player class summary with long names across 1440×900, 1280×720, 1024×768, 768×1024, 390×844, 320×568 and a short 1024×540 rail. Includes keyboard navigation, dialog lifecycle, safe refresh/denial, session transitions and the built Attendance scanner against the fixture. [Smoke runner](../../../../../scripts/admin-v2-browser-smoke.mjs) |
| Player | `npm run browser -- player-terminal.spec.mjs player-shell-responsive.spec.mjs market-history-gap.spec.mjs market-review-realtime.spec.mjs player-story-delivery.spec.mjs player-dashboard-optional-panels.spec.mjs --output "$evidence/player"` from `player-terminal/` with Playwright 1.59.1 and Chromium 147.0.7727.15 (revision 1217). Exit 0, 46 passing checks and six project-specific skips. Desktop Chrome and Pixel 7 emulation cover all 16 route entries, keyboard activation, shell reflow, reviewed trade focus under refresh, genuine gaps in chart history, optional Dashboard reads and Story dialog lifecycle. The first run had two route-smoke failures while the CI fixture was absent. Both passed with the checked-in workflow's browser-only runtime configuration materialized in the scratch checkout. [Player configuration](../../../../../player-terminal/playwright.config.mjs) · [CI fixture recipe](../../../../../.github/workflows/player-terminal-verify.yml#L153-L165) |

Existing CI and these runs support a working evidence matrix of Chromium desktop with keyboard/mouse on both surfaces, Chromium narrow layouts for Admin, and Chromium desktop plus emulated mobile/touch on Player. These browser projects are not evidence of the classroom device fleet or a product version-support policy. No source in the reviewed contributor, architecture, operations and support documents established one. Device and browser inventory, native touch and zoom, other confirmed browser engines and full matrix qualification remain open where applicable.

## Screenshot comparison

The [capture runner](capture-baseline.mjs) uses the root Playwright installation and the [Admin synthetic fixture server](../../../../../scripts/admin-v2-browser-fixture-server.mjs), restricted by the runner to read-only requests to its own loopback origin. Player uses the existing standalone preview mode. The Market visual fixture adds 30 dated preview observations with a deliberate one-minute gap, and the runner asserts that the current chart plots those observations and exposes the gap. The original undated preview remains covered by the existing no-chart test.

The [baseline manifest](baseline.json) has nine PNG checksums and layout measurements for Admin Overview, Player Dashboard and Player Market at 1440×900, 390×844 and 320×568. All nine matched byte-for-byte in separate Chromium 1255 launches. Each page stayed within the viewport width. A temporary manifest with one deliberately incorrect checksum exited 1 and identified the matching Admin sample filename. The capture pins the macOS rendering environment and Chromium version, device scale 1, fixed clock, locale, time zone, reduced motion and animation-free screenshot settings. It waits for loaded views, document fonts and images, and uses the checkout's font declarations and OS font fallbacks.

Run from the repository root after `npm ci` and provision the pinned browser with `npx playwright install chromium` if needed.

```sh
evidence="$(mktemp -d)"
runner=docs/operations/evidence/frontend-redesign/frd-005/capture-baseline.mjs
node "$runner" "$PWD" "$evidence" compare
```

Comparison checks the pinned environment and fails on a changed PNG checksum while retaining the actual PNGs and a receipt. Use a new empty evidence directory for each run. Use `capture` to create a candidate receipt, then review the PNGs and the intended differences before adopting a new baseline. Pass a reviewed manifest as the fourth argument to `compare` for another explicitly recorded environment. For a before/after pair, capture the recorded source and the candidate on the same rendering environment. Apply the full browser matrix as its own qualification step.

## Visual review

Codex inspected the source screenshots for both tracks. These findings describe the initial UI and inform the paired redesign compositions.

- **Admin Overview.** At 1440×900 the class name wraps onto two lines and the top-bar identity truncates. At 390×844 the stacked lifecycle controls push the class card below the operation panel, and at 320×568 the lifecycle heading wraps beside its refresh control. Preserve access to the current class and labelled actions while improving their hierarchy. [Admin Overview and operations tasks](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-201)
- **Player Dashboard.** The attention label and item count visually run together on desktop and mobile. At 390×844 the action queue fills most of the first screen before the financial summary. The bottom navigation stays visible in the narrow capture. [Player Dashboard task](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-101)
- **Player Market.** The desktop chart shows the seeded discontinuity as a gap. At 1440×900 the first asset directory row wraps its name one character at a time and the label runs below its card. On mobile, the full row of summary cards becomes a column and the chart falls below the initial viewport. [Player Market task](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#frd-104)

The tested fixture environment and screenshot comparison are available for FRD-003 to use. Release, 200% native zoom, fully connected cross-role journeys and physical-device validation retain their own evidence requirements.

## Classroom device scope

On 13 December 2026 the owner confirmed that laptops, tablets and phones are required. The confirmed form factors guide the responsive checks. Browser names and minimum versions, operating-system and managed update policy, required assistive combinations and the physical Attendance reader remain open. The original fixture support and later mounted proofs are exact local samples. Qualification still needs the representative approved browser and device configurations.
