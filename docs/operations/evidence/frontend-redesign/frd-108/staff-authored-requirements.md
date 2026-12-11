# FRD-108 Staff-authored submission requirements

## Source and behavior

Application `2390a90e0e261db534024319b0372f784f653d04`, tree `74b0bcc4956d8533fcab33bd700cb01c8029b59c` on `feat/econovaria-frontend-redesign-freshness-20261210`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

The Staff form writes `requirementsPayload.manualText`. Both Player read models now include it in the existing submission requirements. An identical structured row appears once. Existing structured requirements retain their established precedence. The detail shows the supplied text as text and preserves its line breaks. When no requirements are listed, it directs the Player to separate instructions only if those instructions are present. [Staff form](../../../../../admin/v2/src/routes/contracts/ContractForm.js) · [Scoped Player model](../../../../../player-terminal/src/features/contracts/contract-read-model.js) · [Bootstrap model](../../../../../player-terminal/src/api/contracts-read-model.js) · [Contract detail](../../../../../player-terminal/src/pages/contracts-page.js).

## Verification

The installed Contracts detail passed 12 mounted checks with Chromium and WebKit at 320×568 and 1024×540. The fixture used the current Staff shape with independent objective and instructions, multiline bilingual text, an HTML-like literal label, and a long word. It verified the original line breaks, readable layout, the existing submission control, empty tabs and recorded Staff review. Focused Contract read, acceptance, submission, Story and route checks passed. [Browser cases](../../../../../player-terminal/tests/browser/player-contract-review-history.spec.mjs) · [Model cases](../../../../../player-terminal/tests/contracts-flow.mjs).

| Evidence | SHA-256 |
| --- | --- |
| Mounted run | `802f84473a4300df20abd8b86066c7b3c255b404b069bcf58832a35878d78780` |
| Structured browser results | `06f98a3ccbcb28ff261990acdf5500070d261689c1bf56fc4f16ea0fd5ec1c74` |
| Four mounted capture hashes | `b3d69765f9f526f8c65a9ca4e84f795dc2d24376fbdcd729fa0a37431a7bc87a` |

## Next scoped work

Verify a Staff-authored Contract in the protected classroom and follow it through Player discovery, submission and scoped review. A typed required-item relationship needs validated same-class authoring and a canonical item reference. [Contract relationship dependency](../frd-113/issued-contract-rewards.md#next-scoped-work).

## Assembled candidate gates

The repository suite, full Player verification and architecture audit passed. The installed Inventory retained-reward and exact Contract handoff cases also passed all 12 checks on this application revision. The repository suite retained two conditional skips for GNU tar release archiving and the dedicated PostgreSQL mixed-reservation case.

| Gate | SHA-256 |
| --- | --- |
| Repository suite | `757430deb8182ad3b8c393c8fa75a22ce7bc910455ed00048fda4ff0965e3d6c` |
| Full Player verification | `39c3ecf0c8e9dae7d0a3e3b2804f6e036be7b824dacb1beb61f67f3a7f06dac7` |
| Architecture audit | `49ce108ce202bb9dcd6984d5b414a390e496589d9533bce4274787a3c262725e` |
| Assembled Inventory browser results | `9201859d84154eebbcca2b2623fc5296ccf7e62a6e81ff36509c5171f6937cb8` |
