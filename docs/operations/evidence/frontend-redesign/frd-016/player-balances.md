# FRD-016 exact Player Banking balance projection

The existing DEP-04 owner is [draft #1129](https://github.com/kohnerbouchard-star/Student-Profile/pull/1129), inspected at `327f28dc870c93b3e70e17f7f20a73898fe709b2`. Its runtime commit `195f3f29db53ffd5dbd4b4920caedc65260d5b1b` is integrated as `9d49cc99d3590d46576f29a066dc01fbcdbc2db4` on the redesign branch. Fourteen of the 21 owner paths are byte-identical. Seven overlap the redesign and retain its scoped form errors, Market controls, dialog layout, and FX order display. The owner's preview, publication and verification configuration stays on the owner draft.

The existing Banking and FX repositories use the same scoped `list_player_bank_accounts_v1` result. PostgREST projects posted, held and available as text while the values are still PostgreSQL decimals. The existing public projection keeps legacy numeric aliases where representable and carries exact strings for Player displays. Server-derived ownership, holds, settlement, quote logic and mutation guards stay with their existing implementation. [Scoped repository](../../../../../backend/src/domains/economy/infrastructure/supabasePlayerBankingPublicRepository.ts#L24) · [DTO](../../../../../backend/src/domains/economy/contracts/playerBankingPublicContracts.ts) · [Frontend values](../../../../../player-terminal/src/api/banking-balance-values.js)

Verification on the integrated source:

- The pinned Supabase SDK generated the expected scoped RPC POST and all three `::text` fields, then returned the exact strings through an intercepted transport. This checks serialization parameters and client handling. Protected database and deployment evidence belongs to the owner draft.
- Focused backend and Player runs passed 50 and 96 tests respectively. Full Player `npm run verify` and backend `typecheck:all` passed.
- Ten mounted Chromium precision tests passed, with a final two-case real-shell follow-up at 1440 and 390 CSS px. They checked distinct very large posted and held values differing at the eighteenth fractional place, tiny positive availability, confirmed zero, and unavailable hold/availability. Browser text ranges fit each balance heading or term. [Mounted spec](../../../../../player-terminal/tests/browser/player-banking-fx-precision.spec.mjs)

The paired Admin projection now reports exact posted balances through its existing authorized roster. Clock, language, broader route formatting and connected acceptance remain open. [Admin receipt](admin-banking.md#paired-exact-posted-read).
