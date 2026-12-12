# FRD-214 News publication review across class changes

The local runtime comparison started at `492dd403587bc0deaf0fbbd7a615d092b707e3fc`. The existing Admin News controllers passed the scoped interaction, so the tranche adds a mounted regression. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Mounted Admin fixture](../../../../../scripts/admin-v2-news-events-browser-smoke.mjs).

The teacher filters a timeline with 23 matching rows and opens a publication far below the fold. Escape restores the exact opener and scroll within two pixels and keeps both filters. When the teacher reopens the publication and its exact read is held, the open drawer makes the underlying class picker inert. Following the existing authorized URL for a second class runs normal session bootstrap and opens that class with clean filters, its own scroll position and no earlier drawer. Its matching row has the same visible definition and positional key as the first class. Its publication request still targets the independently recorded effect in the second class.

The previous browser request canceled on both engines. The fixture then offered that response while the new exact publication read was still held. The drawer continued to say **Loading stored bulletin…** and rendered only the newly selected class’s bilingual headline and explanation when its own read completed. The mounted cases recorded three exact publication reads and zero writes per width. The existing permission-denial check still stopped before any Campaign read. [Timeline](../../../../../admin/v2/src/routes/news-events/NewsEventsTimeline.js).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Admin mounted test blob | `317a928e24d9df87b4d4557fd5329e260e55bdf3` |
| Exact Admin source manifest | `16ec10ba3e1ceaf873a7341bbf83453823b1b4fc5624e04d6c526d5a833e06d9` |
| Full Chromium, 27 mounted groups | `352a4a5ef93394c6892a1c73f31c904161e664482ed9d04e40f3f4e825379e0f` |
| Focused WebKit, 320×568 and 1024×540 | `f357ec08be9239eb7dd2ad8068abbc4f646b2092f13cd5f77597a7dfa570777a` |
| WebKit diagnostics matched the same-width runtime baseline | `3b3285a71e6e0243ee6a8dfecdacd4825f526af84a172d88a4af6b50958e7f7b` |
| Chromium 320×568 newly selected bulletin capture | `c92ce29dbe6559ca5592b09a2afaec791f229d858c373ae78c09dc231d54e262` |
| Chromium 1024×540 newly selected bulletin capture | `19d90503c32de9ab48c677cb944d44075b0ddddc3053d00ba7468cfa638a2e68` |
| WebKit 320×568 newly selected bulletin capture | `6decb5fc3c5c4f09e5cbe424c3aee346254f8badc93b4fda253629dc0c444c68` |
| WebKit 1024×540 newly selected bulletin capture | `e32f7b47f9e605587c006f173eadbbbbf0c1513fb2f4e7560776f3aca08a556a` |
| Focused News Node, 72 passed | `13dbc4836d9a1da5350cb4200977e5b6c36dd73d444aaec14424d867089d71fd` |
| Full Admin Node, 442 passed | `4a77865e9b4512613b21d3c4cf3f86d0772ac8561186e6a6e5c6b07f2668b6cf` |
| Mounted permission denial | `b2e8b5c31adcdb9ff671e5f675e072b0a7fd8476adc3c92491976d0107e3c0f5` |

The actual teacher scheduling, Campaign audience and individual Player delivery still require protected evidence through the established owners. [Recorded Campaign publication](recorded-campaign-publication.md) · [Campaign audience draft #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124).

The next local copy check begins with the existing failed-publication retry form and its **Recovery queued** notification. Exercise the required reason, the exact reviewed publication identity, and the wording while waiting for the stored publication result. [Retry form](../../../../../admin/v2/src/routes/news-events/NewsEventsDetail.js) · [Recovery controller](../../../../../admin/v2/src/routes/news-events/NewsEventsController.js).
