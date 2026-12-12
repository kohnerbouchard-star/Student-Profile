# Local replay of the integrated redesign migrations

Two clean local Supabase resets applied all 503 repository migrations at `f1757bb9e831676d840d7c7d8ad749bc1caf6c76`, migration tree `1f428bb129f93d57a4e06cb34654024bc1f88e3c`. Both compared exactly with the expected ledger. The effective schema exports matched each other, and the runtime catalogs matched each other. Docker Engine 29.5.3 ran the pinned Supabase CLI 2.109.1 with PostgreSQL 17.6.1.143 and PostgREST 14.14. The existing Campaign recovery and Crafting progression SQL checks passed on the same isolated instance.

Standard database lint completed and reported an error-level `42P01` for the known temporary relation in `private.create_purchase_funding_quote_core_v1`. Its CLI process exited zero. The context-aware lint pinned to `1d9ea2a792bfa5cfa12cb4f57bd15a1c4b824e0e` checked 563 routines on this database and passed its clean run and both error-level negative controls. The canonical CI lint owner remains open. [Context-aware lint owner](https://github.com/kohnerbouchard-star/Student-Profile/pull/1128).

The same migrated instance supported the real Player and Staff checkout comparison. Its disposable containers, volumes and networks were removed and verified absent. The older named FRD-214 fixture was also cleaned up when Docker became available. Any matching protected release still needs its exact build and hosted database and browser receipts. [Business Store checkout](../frd-304/paired-business-store-checkout.md) · [Staff publication retry](../frd-214/reopened-publication-retry.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd400-local-release/replay.3mwheu/source-trees.txt` | `89fa54c79db42ae5c7b607d536a998b6a299cdef00cb0b3ebac77fc743109c69` |
| `frd400-local-release/replay.3mwheu/applied-1.txt` | `e072751bfcd18b4fee9952d51656cc76922a87aa9b6473d4376095c7bd2b560f` |
| `frd400-local-release/replay.3mwheu/applied-2.txt` | `e072751bfcd18b4fee9952d51656cc76922a87aa9b6473d4376095c7bd2b560f` |
| `frd400-local-release/replay.3mwheu/schema-determinism.json` | `52077389c4a28e43ae3a959f8aa80dbb799573bc0f110d53e14a4ce903f6d8fc` |
| `frd400-local-release/replay.3mwheu/catalog-determinism.json` | `cb312ff72c7bb580c3dcf6b8ba00cf32920378a3f755c45575b754b09901d0aa` |
| `frd400-local-release/replay.3mwheu/context-inputs.sha256` | `d75fb3c64881dbab30a9fcea7ac3e018c308310d84ab327ce50aff5ce40341d1` |
| `frd400-local-release/replay.3mwheu/context-lint-1128.log` | `7e74d08568e7d04097f171e730a9eecc1f24469f0dcbb79f8f878b484f774596` |
| `frd400-local-release/replay.3mwheu/connected-sql.exit` | `640c42b73213706dd07f0deb5380bcf51547d3b004c1c09bf6d8f12a989a6974` |
| `frd400-local-release/replay.3mwheu/residual-resources.txt` | `af392e3282ec9201ad4afb03145a6e0fe0a9cce738ad10020cd14847020c4728` |
| `frd400-local-release/frd214-old-project-resources.log` | `2e80ac25fe9c9f24b2e527dcb5bf72ff53f56fd5269b38ffad74f59dcb4d1948` |
