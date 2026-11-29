# Staging cutover attempt journal

The journal preserves the exact protected attempt and records the outcome in
the same transaction as the migration ledger. It is operator-only, not
installed, and does not grant writer authorization or declare that old Auth or
Storage operations are settled.

The pure `renderStagingJournalPlan` emits the reservation and guarded batch
as separate SQL strings. It binds both to the same in-process native review
receipt and leaves the existing hosted writer authorization denial intact.
There is no hosted caller yet. When wiring it, compute workflow/request
digests from checked-out bytes and verify writer authorization separately;
a review receipt is not permission to apply.

Future protected caller order:

1. Verify the native staging review, exact frozen batch, recovery path, and
   staging connection identity. Install the journal only on that bound target.
2. Reserve the exact request and the run/job that was reviewed. A duplicate
   request, run/job, or active or committed batch reservation is rejected.
3. In the existing guarded migration transaction, hold the ledger lock, verify
   the real provider-backed writer controls, then call `begin_apply`.
4. Run the unchanged 15 bodies, their exact per-migration ledger/hash and
   postcondition checks, and the existing recovery seals. Call `seal_commit`
   in the same transaction and commit once. An intermediate attempt cannot be
   committed without the seal.
5. Independently read the journal and exact ledger before reopening. If the
   result is ambiguous, do not retry or restore by guessing. Only the explicit
   recovery path may record an abort on the original exact ledger. The journal
   doesn't reopen Campaign, resume resets, or rearm cleanup.

The native test uses a fresh listener-free PostgreSQL instance. It substitutes
a synthetic predecessor checksum and uses mock writer interfaces only in
that fixture. A pass is not evidence of a hosted provider drain or a deployable
staging workflow.
