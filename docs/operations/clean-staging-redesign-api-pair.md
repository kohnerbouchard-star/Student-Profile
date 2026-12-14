# Clean staging: Player Market and Admin Overview API pair

This is the first hosted step for the paired redesign checkpoint, not full FRD-401 or a production release.

- Application source: `6821a18b0bfac86f785c5250fba6643205f1e0ea`. SQL migration tree: `5c3260f3112b2f2b51281ff6e7080930cbfd345f` (no migration is run by this workflow).
- In GitHub Actions select **Clean Staging Redesign API Pair** from `main` and enable **apply_staging**. The existing protected GitHub **staging** environment must approve. The assigned staging credential and target must be the clean project. Never use the combined staging/production dispatch for this checkpoint.
- The workflow checks the existing API JWT contract, records the two previous versions and downloads their previous bundles before the first write. Bundle bytes stay private to the runner; the workflow summary contains hashes and versions only. This is not durable backup custody or a rollback rehearsal. The staging operator should retain the recoverable previous bundles privately before approving the run. A partial apply is possible; if reported, keep the frontend unchanged and reconcile the two functions on staging before retrying. Do not rerun blindly or relax JWT settings.
- A passing report shows exactly two staging API versions advanced, unchanged JWT settings, and no changes to other function versions. It does not install a frontend, seed test data, or claim a signed-in test passed.

## Browser follow-up

After the API receipt, build the same source as a private Preview on the dedicated staging Vercel project. Confirm the served source SHA and staging project ref using runtime health before signing in. Preserve the previous staging deployment, all project protection and existing production domains. Use a synthetic class only, with two distinct Players, stock and price history, and a pending loan. Check at laptop and phone widths that a held Market quote survives a chart refresh, and that one teacher loan decision reaches only the intended Player. Do not infer these from CI, a build result, a health response or an empty class.
