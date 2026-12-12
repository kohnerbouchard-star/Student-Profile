# FRD-108/207/302 Installed Contract authoring and reward

Staff created a scheduled written Contract through the installed Contracts editor. Player accepted, submitted and resubmitted it through the installed terminal. Staff requested a revision, approved the revised response and issued the configured cash reward. Player Banking then showed the corresponding posted credit and updated Checking balance. The journey extends the [installed written Contract review](paired-written-contract-review.md).

## Staff authoring and scheduled availability

Staff entered multiline requirements, targeted the assignment to the fixture country, and supplied distinct publication, due and expiration times in the selected class timezone, `America/New_York`. The fixture compared those three saved instants with the Staff request and native scoped Player response. The same class's Player assigned to a different country and a Player in another class did not see the Contract. [Staff editor](../../../../../admin/v2/src/routes/contracts/ContractForm.js#L38) · [Scoped publication rule](../../../../../backend/src/domains/contracts/services/playerContractAvailabilityService.ts#L23).

The scoped list omitted the Contract with its clock set to one millisecond before publication. With the normal server clock restored, it admitted the due Contract with its stored `scheduled` status. The original Player screen still showed that it was too early to accept. The list now marks this authorized publication as available and Player opens its existing acceptance flow. The stored status, expiry and command eligibility remain intact. A legacy record without the marker keeps its earlier presentation. [Scoped list projection](../../../../../backend/src/domains/contracts/api/playerContractPublicListHttpHandler.ts#L156) · [Player availability](../../../../../player-terminal/src/features/contracts/contract-read-model.js#L89).

## Recorded submission and cash reward

The Player stored the first note and evidence link before its response was interrupted. **Check submission status** kept focus and recovered that same submission without another write. Staff reviewed the exact revision, Player received the recorded feedback and resubmitted once, and an outdated Staff review returned 409. Staff approved the latest revision. Its note and exact feedback remained visible after a Player reload. The foreign-class Staff read returned 404. [Player recovery](../../../../../player-terminal/src/features/contracts/manual-contract-submission.js#L55) · [Staff review operation](../../../../../backend/supabase/functions/admin-api/contractReviewOperation.ts#L127).

Staff separately confirmed **Issue rewards** in the installed drawer. The authoritative reward owner issued `5.25 HWC` to this Player’s Checking account. Replaying the same request with its original idempotency key returned the original issuance and changed no ledger rows. The database recorded one issuance, one positive Player credit and the matching system offset. Player Banking added `5.25` to both the exact posted and available values, while the exact hold stayed unchanged. In the first profile the posted amount changed from `9007199254740992.123456789012345678` to `9007199254740997.373456789012345678` HWC, and available funds changed from `0.05` to `5.3` HWC. The installed ledger showed **Contract Reward Cash** and `+HWC 5.25`. [Staff confirmation](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L358) · [Reward command](../../../../../backend/supabase/functions/admin-api/contractRewardIssueOperation.ts#L17) · [Scoped Player Banking read](../../../../../backend/src/domains/economy/api/playerBankingPublicHttpHandler.ts#L51).

The legacy cash object in this case carries an `ECO` default despite the atomic reward owner using the recipient’s assigned country. Staff details and Player Contracts now describe the configured amount in the Player’s country currency. The posting appears separately in Banking with its actual currency. At 320 pixels the listed cash figure has its own row above the other two facts. [Shared legacy cash projection](../../../../../backend/src/domains/contracts/contracts/contractHttpContracts.ts#L147) · [Staff reward model](../../../../../admin/v2/src/routes/contracts/ContractsReadModel.js#L78) · [Player listed reward](../../../../../player-terminal/src/pages/contracts-page.js#L21).

## Qualification boundary

The fixture used disposable PostgreSQL 17.6 and PostgREST 14.14, selected exact repository SQL, synthetic browser sessions and local routing to the existing Staff and Player handlers. It used a synthetic rate-limit response and the list handler’s clock input for the pre-publication check. The post-boundary list, acceptance, review, reward and ledger used their existing runtime owners. This covers scheduled eligibility on the next scoped read, the written submission mode and the supported cash reward. Protected classroom entry, further authoring modes and item rewards still require their own connected evidence.

## Verification receipts

Chromium 147.0.7727.15 and WebKit 26.4 passed at 320 × 568 and 1024 × 540. Compact captures show the reachable Staff footer, readable listed cash terms and the posted Player credit. The source receipt pins `6fb95860d01f378f2e8abf4a061227598e016dff`, tree `dfa729276d3811bf6f6a87ca45d2e6c4322bdff4`, with 12 explicitly pinned Contract-related source and test blobs applied to the archived baseline. The fixture verified all 3,117 archived files before and after the four profiles. It stopped the local services and removed the disposable database. The 18 focused backend tests, 39 Admin Contract tests, Player Contracts flow/list tests, six Player reward tests and style ownership checks also passed.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd302-authoring-reward/schedule-baseline-v3.log` | `43bdba3d2eda0339347a90630963069a163049e3e67f6a4d02d377b56faa175c` |
| `frd302-authoring-reward-responsive/candidate.patch` | `03e84962dcee0ff862f1149a1f74600525b04ec51d6f3556114f4791c8c06d90` |
| `frd302-authoring-reward-responsive/connected-responsive.log` | `ecbff47a76ab22da3df898c8edf5e6af5bf64b4d411bf03ff997e809390ce06e` |
| `frd302-authoring-reward-responsive/run.Lg7tq7/source-after.git-blobs` | `faa188e35fecbe713bb70e6918a9f927d24e4597341d8de9f041a320ae16ad25` |
| `frd302-authoring-reward-responsive/run.Lg7tq7/fixture-sha256.txt` | `db6c190c18b26a325cad53358e358dfbdc0f2652c18a62fcb7534cc98c2ce7f3` |
| `frd302-authoring-reward-responsive/run.Lg7tq7/native-receipts.sha256` | `0f9d66a4cdd16ead01dbe86c468abcd899de1abfc0c53a678dd69c0b99a083ef` |
| `frd302-authoring-reward-responsive/run.Lg7tq7/visual-captures.sha256` | `6dd74da23724111aea55467aef2031eeb8af4311b023e73ab6740817fd9fd977` |
| `frd302-authoring-reward-final/focused-backend.log` | `73de0ff228d80edb7d6883ccb7f8dceffc15ed86d01bcc151257f61c647186b3` |
| `frd302-authoring-reward-final/focused-frontend.log` | `5f45f8b61a48a95d257b34081381833c3b714217e7e60528538485bfdef0d60f` |
