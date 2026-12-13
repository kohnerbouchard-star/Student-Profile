# FRD-400 Joined Admin and Player conversation search candidate

The joined local application combines [Player search](../frd-114/conversation-search.md), [Admin search before paging](../frd-215/search-before-paging.md) and the [shared guarded data checks](../frd-307/shared-conversation-search.md). The local application candidate is `0efb97a73a3fb175b395571583e43f98b60df0ab`, tree `b7f3b3fbab94d295ae8a04f2f98da6e3e59d1fc4`. Its 507-file migration tree is `d8ec182563ef24f5309eca0af83e46e3c01070f1`.

## Local application and archive gates

Repository checks, the 468-case Admin suite, Player verification, Backend typechecks and the full Backend smoke suite passed. The smoke suite’s 456 Admin Edge cases now include a fixture that checks the exact scoped search call and lookahead bound. The joined runtime matches the browser and native evidence sources. The last application commit updated only the older search fixture to represent results returned by the database filter.

Two clean archive builds produced the same 29 artifacts with artifact-set SHA-256 `71fdac34035447ef96e5c95540e75d3fc3190314de014f4baae3d0c0494e9e45`. The check compared 64 frontend files to the source, including both new search modules, Messaging presentation and its stylesheet. All 28 independent Edge archives typechecked after extraction. The archive checks compared the installed Admin search handler and Player cursor projection to their source bytes. The native replay used the same migration tree with recorded provider exclusions.

| Local receipt | SHA-256 |
| --- | --- |
| Repository gates | `63faf62452f0e7200516c6199283d19f0e832cb3c645375790a320f4425e8c5c` |
| Admin suite | `3176598e90e102f370381382fe01d434ac0df5da5d193337b9c70df1314890cd` |
| Player verification | `66dd9c76093e94aa721349ec23bf5d8fed2ad19017b7296ed77b5d8434ff3ca6` |
| Backend typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `7571c7fd0ba5ddd7a48a09ee250e339712dafedec8d59d78004a16cf06aed21b` |
| Archive manifest | `3b17bd7ae8f3daed42da4dec71f924cd36250e75c5c3023f82a5ef88029d2515` |

The Docker daemon was unavailable in both local contexts. Standard Docker replay and lint, protected frontend and Edge identity, and the protected classroom journey remain required. [Previous mounted moderation and release checks](../frd-307/scoped-moderation-and-check-focus.md) and the separate frozen production candidate retain their own qualification records.
