# FRD-010 native Chromium page zoom

On 10 December 2026, a local fixture mounted real Admin Overview and Player Market in bundled Chromium 159.0.8154.6 with root Playwright 1.65.1 on macOS arm64. A temporary unpacked MV3 extension in a disposable persistent profile applied the per-tab browser zoom using `chrome.tabs.setZoom(tabId, 2)` and read back 2. A separate trial page confirmed the mechanism before the served probes. No viewport emulation was requested. [Chrome Tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-setZoom) · [Playwright Chrome extensions](https://playwright.dev/docs/chrome-extensions)

| Measurement | Original | 200% |
| --- | --- | --- |
| Browser window, same CDP window ID | 1440×900 | 1440×900 |
| CSS viewport on both served routes | 1440×813 | 720×406 |
| Device pixel ratio | 1 | 2 |
| Visual viewport scale and computed root zoom | 1 | 1 |
| Document and body width on both served routes | 1440 | 720 |

At 200%, Tab reached a hit-testable Admin **Refresh** control with a visible outline and 40px CSS height. Player **Search assets** had a visible outline and measured 44×44px CSS. Full-frame browser captures of each served route and its focused control were inspected at the original framebuffer size. The sample covers these routes and controls in desktop Chromium with synthetic local data. Required controls inside route drawers and dialogs, the other route families, and classroom browser/device policy retain separate acceptance.
