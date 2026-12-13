# FRD-400 Joined older conversation history candidate

The exact joined local application is `02538934cb0788cfacbe6b3b8d3848e9d1c79276`, tree `041f4a8f1fd65c2d9ea399f97349bfab9bfddc3d`. The migration tree `818ebea952c78e78c6fc564e94ed959be453d86c` replayed 509 application migrations in order. [Shared native verification](../frd-307/paired-older-history.md) establishes that Staff and both Players read the same older message, with the appropriate moderation visibility before and after the existing action.

Repository checks, all 468 Admin cases, the Player source verification, Backend smoke including 458 Admin Edge cases, and all 28 Backend typechecks passed. Both browser engines verified the respective history paths. The existing WebKit Friends interaction remains a separate controlled repaint regression on both the prior and joined source. [Player browser evidence and repaint receipt](../frd-114/older-conversation-history.md#mounted-compact-evidence).

Two clean local builds produced 29 matching release archives with artifact-set SHA-256 `42ed0f3d78968d79358e7d5aaab482794e098e7160c1193584f25420a31a2520`. The verifier compared 71 browser files and typechecked all 28 extracted Edge roots. It required seven explicit comparisons from archive to source, four in `admin-api` and three in `player-api`. This pins both exact history implementations and the authorized read boundary in their actual release packages.

| Exact local receipt | SHA-256 |
| --- | --- |
| Repository gates | `7bfb8cdf6a0c4cbf41dbbfbdb306586db24327f52638de91286d03ca44e7ee2e` |
| Admin suite | `3348e64e6adba0b767f22b944dcff9bbcf4a9c139612eb1c21fdd10163a0552a` |
| Player verification | `0f2cc5f4dbbb838f619475b4bfdce18cc7dd205924b5d9f41617f5f9138ff60d` |
| Backend typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `a7ba270f6e36b078f363b62b7424c7f9e8b571e809ee07f923051dcfb82557d9` |
| Explicit archive verification | `b609bd1defb8fea0b95a9d9038662315ca6f52f2aab1ae7959968ac50af7a695` |

The standard Docker replay and lint, protected classroom journeys, and exact hosted frontend and Edge identity remain required for release qualification.
