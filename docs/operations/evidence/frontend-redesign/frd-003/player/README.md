# FRD-003 Player reference compositions

[Open the Player reference](index.html) from a local static server rooted at this repository. Dashboard, Market and the Contracts story are separate views in a shared frame for the synthetic Student Mina Park in Global Markets Class 2B. The three reference routes use the current `#dashboard`, `#market` and `#contracts` hashes. The rendered controls use fixture data and local state. The trade and Story confirmation buttons show unavailable states. Pending and confirmed outcomes are separate selectable reference states.

## Navigation and hierarchy

| Player destination | Reference decision and behavior |
| --- | --- |
| Home → Dashboard | Put the current Contract decision at the top. Keep Checking, holdings and an explicitly unavailable Inventory summary ahead of the attention queue on mobile. Place recent account and assignment activity below the immediate action. Use text to name the home region next to the existing world illustration. |
| World, Finance, Work, Trade, Messages, Profile | Preserve existing Student destinations, role gates and deep-link hash semantics. Use visible, restrained reference navigation on desktop and labeled shortcuts at the bottom on narrow screens. The complete navigation and domain controls are recorded in the [FRD-002 inventory](../../frd-002/player.md). |
| Finance → Market | Place search, sector and the full-word listing rail beside the selected asset on desktop. Place the selected asset and its chart first on mobile, with a Find asset action that focuses the directory search. Keep list and detail state in place while changing ranges. Maintain an order draft per ticker. The quote and chart display their recorded time context and distinguish a loaded quote from missing history. |
| Work → Contracts → illustrated decision | Show class, chapter, location, speaker, deadline and unresolved choice before review. Offer two distinct alternatives and a reasoning draft. Keep deadline and state explanations in text so the scene remains usable when media fails. Returning to Dashboard preserves the local example draft. Native review dialog dismissal returns to the opener; reference state changes preserve the form draft. |
| Proposed Chronicle | Keep the Chronicle visible beside the example confirmed outcome. Existing Contracts progress and Story delivery are candidate records. Player history, scoped pagination and read-only replay remain under FRD-033 and DEP-12. |

The palette starts from graphite `#101820`, surfaces `#18242d`, ink `#ecf3f5`, teal actions `#68ddcd` and amber attention `#ffd18b`. The Player UI uses system sans with Korean fallbacks, tabular values and a restrained serif for page titles and the current objective. The reference reuses the native application’s icon family, with content-driven cards and 44px controls. The sticky class context remains visible through scrolling. The app’s terminal renderer, auth/session state and role boundaries remain the production owners. [Icon source](../../../../../../player-terminal/src/components/icons.js) · [Player design contract](../../../../../roadmaps/econovaria-frontend-redesign-master-v1.md#3-design-contract-for-admin-and-player)

## Contract evidence

| Reference | Current owners and follow-through |
| --- | --- |
| Dashboard | Checking and positions map to Banking and Portfolio reads. Assignment context maps to Contracts progress. The view distinguishes unavailable optional data from a reported value. First-use treatment and optional section updates belong to FRD-101 and the shared shell/render owners. [Dashboard route](../../../../../../player-terminal/src/pages/dashboard-page.js) · [Resource loader plan](../../../../../../player-terminal/src/api/resource-plan.js) |
| Market | The figure uses the existing recorded-observation utility and fixture observations with a deliberate time gap. The listing uses a long test ticker and a Korean company name to exercise separate identity and numeric cells. The current app separates directory quotes from selected-asset detail. Independent chart refresh is labeled proposed and belongs to FRD-020/021. Production review and receipts remain in the order flow. [History utility](../../../../../../player-terminal/src/features/market/price-history.js) · [Market read adapter](../../../../../../player-terminal/src/api/backend-routes-core.js#L234-L241) · [Market review owner](../../../../../../player-terminal/src/features/market/market-order-flow.js) |
| Story | The fixture follows the mounted Contracts action schema of one explicit option and rationale. Story delivery remains separately scoped. Pending and confirmed states show a bounded illustrative result without introducing a reward or trade. The new pier illustration uses the supplied responsive WebP set with descriptive text and an explicit failure fallback. [Contracts action](../../../../../../player-terminal/src/features/contracts/story-decision-flow.js) · [Story delivery owner](../../../../../../player-terminal/src/features/notifications/story-delivery-flow.js) · [Pier illustration](../../frd-004/assets/northreach-cargo-pier.webp) |

## Visual review

- FRD-005 found that Dashboard attention crowded the resource summary on mobile. The reference places both the immediate objective and the resource summary in the initial mobile view, and gives the count its own badge. The first rendering exposed a stretched world image, so the final card uses the source aspect ratio, an independent height and the optimized reference derivative. [Map derivative](../../frd-004/assets/world-map-preview.webp)
- FRD-005 found character-by-character listing names on desktop and a chart below the first viewport on mobile. The reference keeps company names and tabular market values in separate cells. The long English label wraps by word and the Korean label remains readable. Mobile prioritizes the chart and keeps a route-local search shortcut. The first capture also exposed inherited scroll after following Dashboard shortcuts. Route changes now focus main and reset scroll so the new view starts with its class context and title.
- Story starts with no option selected. The primary decision and two meaningful choices sit directly below the scene and deadline. The short review uses a constrained dialog body with reachable actions. The Story image crop retains both workers and the crate at the reviewed sizes. The text fallback keeps the speaker, deadline, options and rationale available.

Chromium 159.0.8154.6 on macOS arm64 rendered six states at 1440×900, 390×844, 320×568 and 1024×540. All 24 captures fit their document width. The 390px Market chart ended at 541px, above the bottom navigation, with the search field visible. Review actions remained reachable in the short viewport. [Capture and source checksums](receipt.json)

The reference uses explicit Dashboard, Market, Contracts and Story state routing. The capture checks that an unknown route opens Dashboard and that the existing interactions still work. A corrected rerun matched all 24 screenshots at the pixel and layout level. The receipt records the current source and PNG checksums.

## Reproduce the render

Install the repository's root dependencies and cached Chromium using the FRD-005 environment. From the repository root, pass a scratch directory for the artifacts.

```sh
evidence="$(mktemp -d)"
node docs/operations/evidence/frontend-redesign/frd-003/player/capture.mjs "$evidence"
```

The [capture runner](capture.mjs) serves reference files through its loopback origin and intercepts browser requests outside that origin. It verifies viewport bounds, Market asset selection and range retention, ticker-scoped draft separation, synthetic review focus return, Story draft preservation, unavailable confirmation controls and the image fallback. It records the browser identity, viewport, dimensions and PNG checksum in the capture receipt. This reference review is scoped to synthetic content and interaction. The production and owner acceptance requirements remain in the master.
