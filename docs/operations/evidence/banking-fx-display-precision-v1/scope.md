# Banking FX quote display precision

Roadmap: BANKING-FX-DISPLAY-PRECISION-001; a bounded presentation slice of T027.
Base: edd76e93d47c53aa064802a91ab6b806ea48d702. Draft publication and final-head CI pending.

## Scope and receipt

The quote DTO already carries exact nonnegative decimal strings and source/target minor units. The old generic formatter coerces through Number and clips to two fraction digits. It renders `0.00000001` as zero and `999999999999999.99` as `1,000,000,000,000,000`. Quote rates/spreads had separate binary conversions and rounding.

The Banking-specific presentation helper groups the whole part with BigInt, retains every meaningful supplied fractional digit, pads to the quote's declared currency scale, and shifts the decimal point textually for percentages. It does not round, recompute a quote or change its DTO. Missing/malformed fields are Unavailable; zero remains zero. Decimal Number inputs are deliberately rejected because the normalized quote contract requires strings. Locale separators use Intl with Latin digits, matching the supplied decimal contract. History rates share the exact rate display helper. Historical order amounts and general account balances remain outside this first quote slice.

The browser quote normalizer now rejects missing/null fee and spread under the already-required server DTO (`playerBankingFxContracts.ts` lines 59–60), rather than fabricating zero. Explicit `"0"` is retained; malformed API quotes use the existing INVALID_RESPONSE failure path. This changes no DTO field type or server rule.

Unchanged: order normalizer, public keys, endpoint paths, authorization, capability checks, immutable quote-key form payload, economic writes, holds, settlement and all SQL. No new API, migration or credentials. This is not evidence of a settlement defect.

No live changes: no hosted settings, Auth actions, databases, deployment, workflow dispatch, release branch, protections, emails or password flows. Only the exact feature branch receives a Vercel deployment opt-out. Its existing exact-config test is extended by that single entry. #1082/#1083 and cleanup branches are untouched. Do not merge until #1082 retires the automatic domain-activation path; normally integrate the resulting main and requalify first. No production promotion is authorized.

## Validation

- Seven new Node test groups cover zero/unavailable/malformed, scales 0/2/3/8/18, tiny values, high and near-equal exact strings, locale separators, exact percentages, actual quote rendering, unchanged DTO/key and disabled capability gate. Included in normal Player verification.
- The actual main renderer fails the new rendering regression; candidate passes.
- Three mounted quote cases are registered for both existing desktop/mobile projects: precision, quote-specific scales, unavailable/gated terms. Existing FX browser cases retained.
- Final full-check results and exact public source identity will be recorded after qualification; no runtime acceptance or green CI claim yet.

## Staged exact balance contract follow-up

1. Inventory every consumer of the shared Banking producer and balance projections before changing the DTO. Current loss sites: `backend/src/domains/economy/infrastructure/supabasePlayerBankingPublicRepository.ts` money() converts literals to Number (line 229); available fallback subtracts Numbers and rounds at 1e-8 (lines 155–157, 182). `player-terminal/src/features/banking/banking-fx-read-model.js` normalizeBankingFxBalance (line 128) also normalizes to Numbers. Include ordinary ledger, FX overview, Dashboard/shell, advisory form checks and transfer consumers. Preserve each existing signed/unsigned domain rule; do not silently impose the FX nonnegative rule on ordinary ledger balances.
2. Add an explicitly versioned read DTO carrying canonical decimal strings for posted, held and available plus currency scale and availability provenance. Prefer an opt-in/versioned response with parallel contract qualification, rather than changing the types behind existing fields. Preserve reported availability and unknown holds; derive availability only under the existing known-hold authority, using exact decimal arithmetic at the producer. Define supported magnitude, scale, exponent rejection, signed values and canonical zero without widening write limits. Do not infer a new monetary rounding rule from this display helper.
3. Qualify producer and new consumer projections together. Test posted `999999999999999.99`, held `999999999999999.98`, available `0.01`; posted `1.000000000000000001`, held `1.000000000000000000`, available `0.000000000000000001`; zero/zero/zero; positive posted with unknown hold/availability; explicit reported zero; signed posted/available where currently allowed; malformed/null/overflow/unsupported scale; wrong currency/account isolation; mismatched reported arithmetic must fail closed or report unavailable according to the reviewed contract. Never subtract those values in browser Number arithmetic. Run compatibility goldens for retained version, equality/ordering tests, source schema validation and consumer inventory checks.
4. Migrate route, Dashboard/shell and advisory consumers explicitly, one bounded dependency order. Add currency-aware historical order/account display using the validated currency catalogue only after its required metadata and unknown-state behavior are qualified. Preserve all grants, server-derived ownership, write limits, transaction and idempotency behavior. Remove the old read contract only after every caller is audited and version cutover is reviewed. Hosted validation and rollout require separate authority; no financial write or settlement change is part of this plan.
