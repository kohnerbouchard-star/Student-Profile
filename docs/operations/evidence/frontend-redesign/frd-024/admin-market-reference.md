# FRD-016, FRD-024 and FRD-204 Admin Market reference prices

The Admin directory and instrument detail use **Change from reference** for the comparison against the listing's stored reference price. The activity panel identifies the stored opening price, high and low separately from the archive observation's own interval and the currently plotted range. Exact text retains the listing currency and digits. A zero reference keeps the signed amount and leaves the percentage unavailable. DEP-22 still needs an authoritative close timestamp and contributing session before the UI can label a value as a prior session close. [Directory](../../../../../admin/v2/src/routes/market/MarketInstrumentDirectory.js) · [Instrument detail](../../../../../admin/v2/src/routes/market/MarketInstrumentDetail.js) · [Activity panel](../../../../../admin/v2/src/routes/market/MarketActivityPanels.js).

The local source commit is `944a4e22a9dea2ecb6acb4b6fdaf1908bc893379` (tree `8dd7eb1393eead3e99175f523910e90ca5a009cf`). All 50 focused source tests and all 39 Chromium browser checks passed. The two focused WebKit layouts at 320 × 568 and 1024 × 540 passed with the fixture's existing report-only CSP diagnostics. Browser assertions and reviewed captures show NRC 99,999,999,999,999.9999 against NRC 99,999,999,999,999.9998 as **Up +0.0001 (<0.0001%)**, with the separate extrema and capitalization intact. The movement wrapped in the compact directory, and the short drawer retained its accessible history controls. Each focused run made three board and three normal detail reads, with zero extra reads or writes from filtering. The result is local. Protected Admin acceptance and authoritative session-period provenance remain pending.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-admin-reference/source-git-blobs.txt` | `e7ee84c36051f57353eeb13a56d46efdc35a23d36a6cb601bf549b2f7c512592` |
| `frd024-admin-reference/source.log` | `9d7b5e0d02523beda5f8308278ea6937ed0a362a12fd86a09c3353842d3c3058` |
| `frd024-admin-reference/chromium/admin-v2-market-browser-results.json` | `f018368ca86d931ff862b3afecc86cea1de353dedd5e5c34e3bcd5e0acd5ad34` |
| `frd024-admin-reference/webkit/admin-v2-market-browser-results.json` | `72d81fb78b20033d8dfa5782ace441e3de0acd39610a38954dc67d648f60719c` |
| `frd024-admin-reference/webkit-short/admin-v2-market-browser-results.json` | `bc4b30c786d9589d29b13afa75cdc7dfb1cc51be292a398bcc123fd78ae430b6` |
| `frd024-admin-reference/webkit/market-reference-movement-directory-320x568.png` | `d75f921d7b9850933e5ecfca86a30236adb06b648bdc0afead8e4a00697ea734` |
| `frd024-admin-reference/webkit-short/market-reference-movement-detail-1024x540.png` | `867ed0147be55645e131eea50efaa06ed3c6e880f087b87cf1d595f3c173050a` |
