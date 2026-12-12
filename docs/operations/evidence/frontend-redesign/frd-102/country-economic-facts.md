# FRD-102 Recorded economic facts in Player World

Application `a3f4ae3803fd4a577f9d2186586c0bc4b8daba28` (tree `40d7c61881a846233fb3fcf24c4133836abbe67d`).

The World map opens the selected country’s economy snapshot from the scoped country directory. Rates retain their percent meaning, indices retain their recorded values and a measured zero is distinct from an unavailable value. A recorded effective instant appears in UTC with the original wire value in the `<time>` attribute. The current country service publishes GDP growth. The World drawer shows a separate Real GDP index only when the read actually contains that measure. The prior drawer could render a missing measure as zero and reframe the exchange rate index as currency movement. [Country projection](../../../../../player-terminal/src/api/country-news-read-model.js) · [World drawer](../../../../../player-terminal/src/components/modal.js) · [Scoped World country service](../../../../../backend/src/domains/countries/services/playerWorldReadService.ts).

**Refresh economy** is available when the signed-in Player’s manifest admits the existing exact Country GET. The drawer keeps the last accepted readings and timestamp while it checks and after a recoverable failure, with visible status. An explicit denial or mismatched response clears those readings. A result from a retired drawer or session cannot update another selection. Closing the drawer restores the initiating map control and its zoom. The map, residence and travel have separate owners and the economy check emits no write. [Scoped inspection controller](../../../../../player-terminal/src/features/world/world-country-inspection.js) · [Installed test](../../../../../player-terminal/tests/browser/world-country-macro.spec.mjs).

The installed Chromium and WebKit matrix passed 16 cases at 320×568 and 1024×540. Eight cover a bilingual country, partial readings, measured zeroes, a held read, failure, recovery, denial and replacement drawer. The other eight rerun the country map, draft and return journeys. Visual inspection verified that the opaque surface keeps readings distinct from the map and that the scrolled metrics remain legible, with two columns at 320px and four at 1024px. Browser evidence uses synthetic scoped API responses. Protected release verification remains open.

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Country projection blob | `60a69106436f5712045965adcc862546c31d812f` |
| World inspection controller blob | `2564c6a0248a9d75becc79691dee47712b8fdf26` |
| Drawer renderer blob | `78b9de47bf6b18d98f8e0b5ac2820ac905d01659` |
| World stylesheet blob | `87191727dc9913d712ef40a62d804587941f8531` |
| Scoped recovery cascade blob | `af74c76ac542f325fe851496557d8b4ff0506ba8` |
| Installed macro assertion blob | `3f6219baa85cb3552f13a311a12e2c6ca3ea017d` |
| 16 installed Chromium and WebKit cases | `45f6c8c2f73178d31bd44a71e1736fcd101aa5c18a80155171b8ab31633d8858` |
| 24-image capture manifest | `6f5ac798c4509aaa54362f55ec5c8bdf0259b8f000d8cd7f01431d50f5593f2b` |
| Scrolled metrics in WebKit at 320×568 | `98f215d59dc04b06bfffdab80f8785747ae9a8e2c33ebd308498e9c40a98b304` |
| Recovered snapshot in WebKit at 1024×540 | `627686742cabc84f9849192018bac430473b1a83b7ba78f51d75438364375cc8` |
| Focused Player behavior and source gates | `b0615c731f741003a9c4800ca21547f490d9edb23bbf80214467ad9aeb42b7dc` |

## Connected local Country verification

The existing Player World handler selected the latest eligible snapshot through PostgREST 14.14 and PostgreSQL 17.6. The actual persisted synthetic Player sessions scoped the same public Northreach code to each class. Three reads in one class returned sequence 38 and 5% inflation. A Player in another class received sequence 19 and 9% inflation. The fixture verified the selected country and player-country assignment, rejection of future observations, missing or foreign-only details, and denied expired or revoked sessions. The World projection and modal retained the exact fractional instant, the reported rates and the numerical exchange rate index from the authorized response. GDP growth rendered where supplied. The canonical response supplied no Real GDP index. The unchanged before and after database fingerprints establish that the proof only read data. [Earlier connected Country and News evidence](../frd-103/related-entity-inspectors.md#connected-local-verification).

The retained local fixture is under `work/frd102-country-economy-native/run.A3yJqU`. The backend source, Edge and migration trees match the [scheduled publication input receipt](../frd-213/scheduled-publication-loopback.md).

| Connected evidence | SHA-256 |
| --- | --- |
| Actual scoped Country and World projection fixture | `36f231d555a790624f98924bf5bea9be40d289cbc44f749611a6f0276689a17e` |
| Production schema extract used by the fixture | `20a0426a38b9a3f2e5e35c6ee1d39b94149f265437737ef2f9de5842094d364e` |
| Exact inputs | `3b6cfa7b669087bd720956badc4630a877997130064918015636904e3668f242` |
| Scope, persisted field values and World markup | `120ab4dd2aa0a660cc654821f94870b4fffbed2ac833ac93b4f2ee999e0fa011` |
| Equal before and after data fingerprints | `81c519b2679ce6950a028f3d98c6ec4077edd4dd380ad14099c300c5c1c4ca2a` |
| Confirmed native shutdown | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |

## Combined application checks

On Node 22.23.1, the full repository checks and Player verification passed on the combined application. The repository suite reported two existing skips for deterministic archive comparison without GNU tar and its opt-in mixed-reservation database fixture. The application uses the existing backend source and migrations. [Admin Node and installed monitor checks](../frd-214/server-checkpoint-timing.md) · [Inherited backend verification](../frd-214/reopened-publication-retry.md).

| Evidence under `work/frd213-214-scheduled-publication-native/` | SHA-256 |
| --- | --- |
| Repository checks, `repository-final-pinned.log` | `986a7c6e28bef680df945e3d30afa3f276a26a6a4c97f908f4849022e7534f0d` |
| Player verification, `player-final-pinned.log` | `8cdea8160517fbace9666dfa8e1a0513bb98b3799e48752c9b4a9ec64d358e90` |
