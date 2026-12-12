# FRD-214 Saved News recovery across timeline filters

Before the change, an uncertain publication retry left an exact saved request in the tab. Searching for a different bulletin hid the original row and left no way to open that request while the filter was active, even though the original bulletin was still loaded. Installed Chromium reproduced this at 320×568 and 1024×540. The existing saved recovery panel now offers unresolved requests independently of the timeline filter. [News controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js#L336) · [Recovery state](../../../../../admin/v2/src/routes/news-events/NewsEventsRecovery.js#L90).

Application `dd898f41d820fe7317941d11a710fb7bce5f8f14` passed 39 installed Chromium cases, both compact WebKit cases and 50 focused Node checks. Each compact case sent one initial synthetic request and checked its exact saved receipt twice while the filter showed the other bulletin. The first read failed and kept resend disabled. The next showed the original recorded time and removed the unresolved shortcut. Closing restored focus to the saved request when it was still available, and to the retained search after confirmation. The installed cases used a synthetic transport. [Mounted regression](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs#L1336).

The independent signed-in gateway attempt at `c6873e40fd28ddc34803213990e7007d858c4889` reached the last of 503 migration entries and stalled at container health checks. Docker Desktop's engine socket disappeared and the loopback Auth probe returned no response. The successful AAL2 browser retry and reload through the real gateway remain open. Check and clean up only the named disposable project `econovaria-frd214-aal2-p9tphc` when the engine returns. The earlier AAL1 denial remains independently verified. [Existing gateway evidence](reopened-publication-retry.md#local-authenticated-admin-gateway).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd214-filtered-recovery/baseline.log` | `d4b4feb72d64d54056f67727531a92ccfde61108d233df287eab6ed915104530` |
| `frd214-filtered-recovery/source.git-blobs` | `b2d1326abee96af5647785491ab5e6a5ea0557f9108215d04433f1ef85ea9646` |
| `frd214-filtered-recovery/node-final.log` | `704cce7fac6d7b26cc61325e2fe59f7be92d8fdf577e0eefb0c82e5cc285693d` |
| `frd214-filtered-recovery/chromium-exact/admin-v2-news-events-browser-results.json` | `a52686f0423dfc19063437cb71d8868d014c02c5920cc1d9398dbcf00807e864` |
| `frd214-filtered-recovery/webkit-exact/admin-v2-news-events-browser-results.json` | `99852982959cb619ae6949d7bbadc8c77119820a159129026de994fd2e1fd9f7` |
| `frd214-filtered-recovery/webkit-exact/news-filtered-saved-recovery-320x568.png` | `c182c4fcc60d282d7b57919b78cddedb5670c265054738b4c05973278230ecff` |
| `frd214-filtered-recovery/webkit-exact/news-filtered-saved-receipt-1024x540.png` | `26a84c3596f863f3a7f27317ea8f5725f7a772beacbeed653e0858be61d97c5f` |
| `frd214-aal2-connected/qualification.p9TPhC/startup-diagnostics.txt` | `e2bd8b37a48f4cbfaacee8c6fea1fcb3dfd53ff6db2505ace1a1029ba5ed3fd3` |
| `frd214-aal2-connected/run.log` | `9e7fa7959937de5d878f0e957d8d757207aa0d0b65afd0235544b3571550c9d0` |
