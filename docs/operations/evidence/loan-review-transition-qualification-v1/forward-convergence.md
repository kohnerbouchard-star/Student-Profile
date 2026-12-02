# Loan Review forward convergence

Migration `20261202083418_qualify_loan_review_preserve_checking_v1.sql` corrects the existing six-argument Admin review RPC. On the production predecessor it qualifies the Business status predicate. On the clean-staging predecessor it restores the canonical personal posting label `checking`. The function OID, comment, owner, signature, role grants and search path are preserved. Both paths yield the same PostgreSQL 17 function definition.

| Installed state | SHA-256 of pg_get_functiondef |
| --- | --- |
| Ambiguous Business predicate, personal Checking | `6cdafd466ffd6bafaf2c88d7199f48f372ce6817b1cc336ef3f1f6420f043c81` |
| Qualified predicate, personal cash compatibility label | `6a84068879397b27b918fc89e39721f1816c5384c7dbacd74d8599c976a002e5` |
| Qualified predicate, personal Checking | `cc22dae1b8a7fce81d167988ddca637a25101bdd26ced1d63b0f63d3f757f5ca` |

The migration also checks the raw function body and authority. It accepts the exact corrected state on replay. An unfamiliar definition, grant or overload interrupts the transaction. The two labels credit the same Checking account, but the requested label is included in transaction metadata, line metadata and the banking request hash. Preserve that evidence for existing and future personal approvals. The application entry point remains the Admin Loan Review POST, which supplies the game and staff scope and six existing RPC arguments.

## Clean staging

1. Release the reviewed source through the repository's qualification process. Verify the immutable Git bytes of this migration and of `20261103082914_qualify_business_loan_review_status_v1.sql`. Run the exact-head disposable Database Replay and Loan Review Transition Qualification checks, including the personal posting-label and replay assertions.
2. Capture the target, ledger shape and all prior receipt hashes in a read-only session. The staging packet requires the existing five-statement frozen receipt, an absent new version and the exact qualified-predicate/cash routine. Recreate the packet from a fresh capture if a bound value changes. Use a single operator and serialize schema changes throughout the window.
3. Run the rollback rehearsal as a single transaction. It executes the new migration and its own new receipt, verifies the result, then rolls both back. Rerun preflight and require the starting function and all prior receipts to match. Run the guarded apply once, then use an independent read-only session to verify the new receipt and the complete prior history. If the submit result is uncertain, run verification before considering a retry.
4. Perform the catalog and caller checks below. Stop promotion on a mismatch. A failed transaction rolls back automatically. A correction after a successful commit is a new, separately reviewed forward migration. Preserve both staging receipts.

## Production with the frozen version absent

A single run of the new migration can fix the function, but recording only that run leaves the frozen version absent. To reconcile both requested histories, separately qualify and authorize a two-version transaction after staging acceptance. Capture the current production target identity, full ledger digest and all six receipt columns. Check that both versions and their idempotency keys are absent and that the function has the precise ambiguous-predicate/Checking preimage.

Under the same ledger and schema change controls, execute the frozen SQL first, assert its intermediate definition and record its own canonical receipt. Execute the new SQL second, assert the corrected definition, preserved authority and all prior ledger rows, then record and verify its own distinct receipt. A renderer may remove only the two reviewed outer transaction wrappers and must preserve every executable statement and the exact normalized source in each receipt. Commit once so other sessions cannot see the intermediate cash-label definition. A rollback rehearsal must restore the function and the entire ledger, including a failure after either insertion. Capture the actual release time separately from the migration version. If the operator authorizes only a single version, keep the frozen version visibly outstanding. Never insert its receipt as a proxy for the new migration.

The existing contiguous-prefix tool rejects the divergent production history. This change registers one repository source at position 20 and preserves the original staging rehearsal selection. It does not enable bulk production reconciliation.

## Hosted acceptance without accounts or postings

Run the independent packet verifier with a read-only transaction in a fresh database session. Require the expected target and full ledger digest, unchanged prior receipts, exact new name and statement bytes, the single expected overload, the corrected full definition and body, and the preserved function owner, grants, search path and return columns. Confirm that the deployed Admin worker source still passes the six expected arguments. Clean staging currently lacks that worker. Record the worker comparison's target and version separately from SQL verification.

The following additional catalog and argument-resolution checks use no account, game or loan data. Verify their results against the packet. Server-side preparation parses and resolves the call. Deallocation discards it before execution.

```sql
BEGIN READ ONLY;
SELECT pg_get_function_result(p.oid) AS result,
       encode(sha256(convert_to(pg_get_functiondef(p.oid), 'UTF8')), 'hex') AS definition_sha256,
       encode(sha256(convert_to(p.prosrc, 'UTF8')), 'hex') AS body_sha256,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_catalog.pg_proc p
WHERE p.oid = 'public.review_player_loan_application_v1(uuid,uuid,text,text,text,text)'::regprocedure;
PREPARE loan_review_contract(uuid, uuid, text, text, text, text) AS
  SELECT * FROM public.review_player_loan_application_v1($1, $2, $3, $4, $5, $6);
DEALLOCATE loan_review_contract;
ROLLBACK;
```

Expected body SHA-256 is `9a8cc83c380df5dfb7849924b2592e82067b8173c7d1ebccdd60a28f3ccb9c5b`. The service role retains execution, the browser roles lack execution and the owner remains `postgres`. Positive Business and personal approvals, their banking metadata and terminal replays are demonstrated with synthetic borrowers in disposable PostgreSQL. Hosted acceptance requires no approval request, Auth account, balance lookup or posting.
