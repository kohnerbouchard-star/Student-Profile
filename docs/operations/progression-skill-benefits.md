# Progression skill benefits

The server-owned skill catalog lists twelve definitions. The audit matched each public skill ID and access capability against the Player, Classroom, Admin and scheduled runtime source. The progression reads, unlock records and achievement counters track ownership for all twelve.

| Skill | Access capability | Gameplay consumer |
| --- | --- | --- |
| Market Literacy | `progression.markets.literacy` | Unavailable |
| Risk Discipline | `progression.markets.risk` | Unavailable |
| Portfolio Strategy | `progression.markets.strategy` | Unavailable |
| Enterprise Basics | `progression.enterprise.basics` | Unavailable |
| Operating Systems | `progression.enterprise.operations` | Unavailable |
| Enterprise Strategy | `progression.enterprise.strategy` | Unavailable |
| Workshop Basics | `progression.production.basics` | `has_player_workshop_basics_v1` grants the scoped Crafting read access to material-plan guidance |
| Quality Control | `progression.production.quality` | Unavailable |
| Production Mastery | `progression.production.mastery` | Unavailable |
| Civic Literacy | `progression.diplomacy.civic` | Unavailable |
| Relationship Building | `progression.diplomacy.relationships` | Unavailable |
| Diplomatic Strategy | `progression.diplomacy.strategy` | Unavailable |

The atomic unlock RPC checks benefit availability before a new purchase. It replays previously recorded receipts and preserves historical unlocks, points, XP and achievements. The Player reads authoritative availability and displays the historical unlocks whose benefits are unavailable. Workshop Basics continues to cost one point at level two and grants material-planning guidance.

Apply the migration before deploying the matching Player and Classroom Edge code and Player frontend. The previous Progression read RPC retains its response shape during that transition.

The native PostgreSQL regression exercises all eleven rejected purchases, a retained historical unlock and replay, an exact one-point Workshop Basics purchase, and cross-Game entitlement checks. The existing native Crafting regression verifies earned XP, transactional claim rollback and replay, and the Workshop Basics entitlement following the normal two-claim path. Run both only against a disposable database.
