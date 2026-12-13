# FRD-400 Joined search, pointer and Market recovery candidate

The exact joined application is `b15bec9b0c668c5c56d982a742dd3b06a9f40cbc`, tree `b411e75dce3b44760ff7329cfb9fd27617134a5d`. It combines [Player Inbox pointer handling](../frd-114/inbox-pointer-activation.md), [exact Staff search matches](../frd-215/open-retained-search-match.md) and [Market Monitor financial recovery](../frd-204/financial-recovery-states.md). The 510-file migration tree is `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`. The search path passed the exact native migration replay and scoped reads. The paired loan witness used the same scoped application and database behavior before the final comment correction. [Paired loan journey](../frd-303/paired-loan-notice-and-repayment.md).

The final repository gate, all 468 Admin cases, full Player verification, all 28 Backend Edge typechecks and full Backend smoke passed. The standalone Chromium Market suite passed 44 checks. Chromium and WebKit verified the respective compact Messaging and Market routes. The prior archive candidate’s architecture check found one extra compatibility marker in a comment. The corrected comment describes the same browser click, and the measured source stayed at the 210-file limit with the existing guard.

Two clean release builds matched 29 archives with artifact-set SHA-256 `da74f44d2156fc147bfba19cadf4a4bb4b6ea5b16ff1053ca1e092ffce0f06f0`. The verifier compared 76 browser files and seven packaged Messaging files in the actual Admin and Player Edge roots. All 28 independently extracted Edge roots typechecked.

| Exact local receipt | SHA-256 |
| --- | --- |
| Repository gates | `b0f8f5a58c83f323957dfad83c578d9ad93ded7cff8b43a561338367f86b0917` |
| Admin suite | `575e47651b5b885b81d7f248b70e47bb808819715d70c089940ae1c02fb1431d` |
| Player verification | `0a1486566348dcac659c70617e068eb4a995527466102ac01951a6a6a4192dba` |
| Backend typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `3dcbe9da9eeeb76c87398ba88832d43bca75e6a0678bf8c54dbcd24a5b5cdf61` |
| Exact archive verification | `4551fbf5dff4ac0e50a1fc1d891530f1028072a1ff9786db1cd9af4fbadf5bdc` |

Standard Docker replay and lint and protected classroom qualification remain open. GitHub staging has required reviewers and a branch policy. A matching joined artifact is still required under the existing release runbook.
