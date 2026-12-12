# FRD-102 Recorded route terms in Player World

Player source `2bd1505fdb41313fc20ed9bf981ef3b361dd7c2a` (tree `de7b0ada95e2fc9a80428f92e30b2278fa777fe3`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The installed baseline `b3c6c906e` rounded 12,345 basis points to ×1.23. It displayed both an explicit zero and an omitted modifier as ×1.00, and left the reason blank next to **Restricted**.

Routes now presents status, reason, fare and duration as separately labelled fields. A recorded value retains the precision of its basis points. A value of 10,000 reads **×1 (no change)**. Missing or invalid terms read **Unavailable**, and a missing reason reads **No reason recorded**. The current World contract admits factors from 1,000 to 50,000 basis points. The explicit zero in the installed fixture reads **×0 (outside current range)**. The geography read supplies the scoped public route reference, status, reason, modifiers and revision. [World route renderer](../../../../../player-terminal/src/pages/world-page.js) · [World runtime service](../../../../../backend/src/domains/world/services/playerWorldRuntimeService.ts).

A confirmed empty list reads **No routes available** and displays a count of zero. A null World read displays **Routes unavailable**. The existing validator rejects omission of the route list from an otherwise non-null World response, and the last accepted list remains visibly stale. Location and residency availability still need independent review.

The installed Chromium and WebKit cases at 320×568 and 1024×540 checked known, neutral, zero, unknown, empty and stale states. Keyboard disclosure and quote controls kept the original ELD 1.25 fare, 12 minutes, expiration and selected destination through omitted terms. A current route closure disabled confirmation. Only the explicit synthetic quote request was recorded. Captures showed labelled values, readable long text and focus without horizontal overflow. [Installed route scenario](../../../../../player-terminal/tests/browser/world-route-terms.spec.mjs).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| World renderer blob | `59bf2a40d82d45bff1f3fd2e47396ab85015451f` |
| World stylesheet blob | `504eab49124e3537833d9e30993ce014842299d4` |
| Installed spec blob | `64e20d752e9fb5c005976291d23e644827f2c593` |
| Baseline Chromium phone and desktop results | `c08ad4e941b1a049425c1733ef67c3d6762836a65a1536135e9d0c34a8747227` |
| Final installed four-profile matrix | `2467c0e26e5da610d3599f49fd25c170c82e1ce5387d0a0c0d59f711da2aeb84` |
| Capture manifest | `0ec2f6b492672a607bdd53c8de923b39f1fcb6219938274d326b776773d2d48a` |
| Focused Player verification, 35 World cases and companion audits | `f2f812e9257134d22e189e3659e311a151e7308de40cca3044d77cdf0880f986` |
| Complete Player verification with pinned Node | `639051c28cdc90f3fe575265e3f2ff9544d5d7fcd5470ed6d5c4a99291aa2373` |

Continue the protected expired-quote journey on its exact candidate. Local Player work can independently qualify availability and recorded arrival or residency context in the existing World inspector. Travel progression remains with [#1130](https://github.com/kohnerbouchard-star/Student-Profile/pull/1130).
