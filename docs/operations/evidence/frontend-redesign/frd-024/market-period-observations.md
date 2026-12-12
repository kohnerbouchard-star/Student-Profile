# DEP-22 Committed observations for class trading windows

Later local evidence covers the finalizer and both scoped chart reads. [Previous trading-session close](market-previous-session-close.md).

The existing Stock Runtime now records the two most recent trading windows in which the class produced a verified stock observation. Each receipt stores the materialized class-local date, IANA timezone, calendar version, opening and closing bounds, associated committed tick, exact per-listing prices and currencies. The market gate and receipt derive their bounds from the same calendar function. The receipt writer uses the tick rows that the existing apply just persisted, after matching the class cursor and ordered time. The class runtime remains the cleanup owner. [Migration](../../../../../backend/supabase/migrations/20261212151708_record_stock_market_listing_period_observations_v1.sql).

A receipt certifies a committed observation during a trading window. It might be followed by a pause, outage, partial period or a later observation. The two recorded windows can have calendar gaps between them. The existing Admin screen continues to present its clearly labeled recorded-range comparison. A separate scheduler-owned finalizer must seal outgoing periods before the available receipts can rotate past them and record explicit completed, empty and incomplete dispositions. The trusted prior-session price can be shown only for a qualified close in the same class and listing currency. [Admin presentation](admin-recorded-range.md).

## Local verification

The migration is in `f69bdb10fa4bcf73e875b2325aeb24142a987245` and has blob `f85a55faa67bc7e5bde493c1be254879942488a7`. PostgreSQL 17.6 verified exact DST and trading boundaries, paused and unentitled scope, replay and timezone overlap behavior, rollback, real raw-tick archiving and an actual restart. The precise persisted example was NRC 99,999,999,999,999.9999 with its stored timestamp. Controlled historical times exercised the private writer's positive weekday path against real persisted rows. The current Saturday runner path preserved its existing apply result and left the receipt unchanged. The new fields stayed inside the existing private runtime row, with the registry and foreign-key inventory unchanged. The five scheduler source checks passed after pointing the Story hook assertion at the existing Story owner.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd022-stock-listing-period-native/run.wuQwao/proof.json` | `3e85fe1611b398dba0be5728252b20296384f7307089a875629f1bbb4d3a5199` |
| `frd022-stock-listing-period-native/run.wuQwao/restart.txt` | `630143d678cb388e503f9edf528f67f6466ee795c54395d3b8ecb807a0a4e558` |
| `frd022-stock-listing-period-native/run.wuQwao/inputs-before.sha256` | `4908deb2a6fa482132746eaccf5bc91b696ceb06804e924fdb4c719891ebab96` |
| `frd022-stock-listing-period-native/scheduler-gate.log` | `b433f096f7752d56d8cce264735eae91102c3a42b97274749188e357f6e7d70e` |
