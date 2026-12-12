# FRD-100, FRD-102 and FRD-301 Arrival answer rejection

The installed Player keeps all selected Arrival Class answers after a definitive rejection. Focus reaches the visible error immediately above **Submit answers**. The next keyboard tab stop is the submit action. Players see “Your answers weren’t accepted. Review them and submit again.” A transport outcome that still needs confirmation continues through **Check your Arrival Class** with the original command identity. [Arrival owner](../../../../../player-terminal/src/features/world/arrival-flow.js) · [World presentation](../../../../../player-terminal/src/pages/world-page.js).

## Exact local source

Baseline application `7784ab8bf4be35a5e7ffbcf91d8295119951b388`, tree `95a4c36ed1d6014a48082259067b51d487e65966`. The candidate adds the four blobs below. The UI text audit is `f7312441f3d95979e677751abe0afaf23b68e28d`.

| Candidate source | Git blob |
| --- | --- |
| `player-terminal/src/features/world/arrival-flow.js` | `f274f67179764ea8267d1118a327f65a079f78f5` |
| `player-terminal/src/pages/world-page.js` | `255c0abdfd9aceaf5f440f94ca592ce46295e3c6` |
| `player-terminal/tests/fixtures/world-departure-browser.mjs` | `d6ff09037b695a598cd8b6673df0712f218c9e49` |
| `player-terminal/tests/browser/world-arrival-feedback.spec.mjs` | `999bc402a6bd5b4a7f4ea134ce1314b09e4c12ae` |

## Installed browser verification

The loopback fixture served the Player entry point and eight bilingual questions. It held one scoped Arrival POST, then returned a definitive HTTP 400. Chromium 147.0.7727.15 and WebKit 26.4 used touch at 320×568 and keyboard at 1024×540. On the baseline, all eight answers returned while the error was below the viewport. The mobile WebKit pending screen left focus on the document, and the desktop WebKit pending heading had focus while it was offscreen.

| Browser and CSS viewport | Baseline error top | Candidate error top and bottom | Candidate Submit top |
| --- | ---: | ---: | ---: |
| Chromium 320×568 | 2573.9 | 260.1–299.8 | 312.6 |
| Chromium 1024×540 | 2373.6 | 249.8–289.5 | 302.3 |
| WebKit 320×568 | 812.9 | 260.1–299.8 | 312.6 |
| WebKit 1024×540 | 2369.6 | 245.8–285.5 | 298.3 |

The candidate focused the pending heading and then the alert in both engines. The focused element and Submit had an unobstructed hit point above the 496px mobile navigation boundary or within the compact desktop viewport. Document width matched the viewport. Each run kept eight checked answers and sent exactly one POST containing only the eight public question and option references. The durable browser check passed all four profiles on Playwright 1.59.1 and also verifies keyboard progression from the error to Submit and confinement of the fixture diagnostic. [Arrival browser test](../../../../../player-terminal/tests/browser/world-arrival-feedback.spec.mjs).

| Scratch evidence under `work/frd301-arrival-submission-feedback/` | SHA-256 |
| --- | --- |
| `baseline/receipt.json` | `a9340c225cffdb1854ccdcdedeb4c120d0daeb9ee05e8d3ca6cf51c0f393aed6` |
| `final/receipt.json` | `1dd3d1ab97d722b84a10e98c7633eb5e9ced6cb847dac89db9b953c9050ef25e` |
| `focused.log`, both WebKit profiles | `c037a13c94d993df667d22662c64912292de55b24a7e933e565fb287e730a29b` |
| `final/webkit-320x568-rejected.png` | `d66c5bb782de832e98823a1a6da2d2a4326291fbd6aa442bc01ba4fbff21b58e` |
| `final/chromium-1024x540-rejected.png` | `cc6f1a4495cbbfbb454217506696bfd79cd7d46e34d2e0cb69cfe70f01e22591` |

`npm run world-runtime`, `npm run dashboard-readiness`, `npm run route-refresh` and `git diff --check` passed. This fixture covers local presentation and a definitively rejected response. The existing native proof covers the confirmed assignment and lost-response reconciliation. Protected first-session Arrival qualification remains open. [Required first-session Arrival](required-first-session-arrival.md).
