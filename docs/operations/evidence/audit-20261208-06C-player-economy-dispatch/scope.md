# AUDIT-20261208-06C player-economy-dispatch

Status `IMPLEMENTED_NOT_MERGED` in [draft PR #1111](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111), owner `refactor/audit-20261208-06c-player-economy-dispatch`, implementation commit `a7004fa4c5888ed3ac338a9a763ebabf19ef1ecc`. Parent intake `AUDIT-20261208`.

`AUDIT-20261208-06` tranche 6C. Player and retained Classroom share economy routing and handler dispatch. Their existing service clients, entry authorization and workforce fallback policy remain explicit at each adapter. The standalone markets foundation remains separate from stock trading.

The real-entrypoint regression passes seven parity and security cases on both main and the refactor. All 67 pinned Player security cases and 92 retained finite source contract checks passed, including checks for connected modules and exact read permissions.

The integration with Campaign main `2d01d7c19e6897fff610bfce2c4bb7c5820ee5eb` preserves the shared economy dispatcher and both entrypoint bindings from combined staging source `faad22ef9e4249ba975176df825fca6d65d11346`. The integrated head requires fresh verification and the protected Player runtime receipt. [Exact-head verification](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111/checks)
