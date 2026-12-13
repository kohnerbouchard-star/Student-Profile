# FRD-307 Paired older conversation history

The joined local runtime `02538934cb0788cfacbe6b3b8d3848e9d1c79276` and tree `041f4a8f1fd65c2d9ea399f97349bfab9bfddc3d` combine the [Player history reader](../frd-114/older-conversation-history.md) and [Staff history reader](../frd-215/older-staff-history.md). The joined migration tree is `818ebea952c78e78c6fc564e94ed959be453d86c`. The two route-specific evidence records cover installed Chromium and WebKit.

## Shared database and authority

One disposable PostgreSQL 17.6 and PostgREST 14.14 fixture replayed 509 app migrations. The prior 507 files kept their verified blobs. The exact Player migration blob `9d554b68` ran before Staff `6cba6b14`. Staff and both authorized Players recovered the same older 34 messages from a retained 134-message conversation. The order remained exact across tied timestamps and public identifiers on page boundaries.

Thirty-two guarded calls covered the shared reads and the existing Staff action. Staff hid the saved older message using thread reference ending `2180` and message reference ending `3112`. Staff's exact history included the stored body and moderation reason. Both Players' older history returned the same public message with moderated placeholder text. Restoring it returned the exact original bilingual body to both Players. The same-class nonparticipant, foreign-class Player and Staff using the wrong class route received nine scoped 404s across the three phases. The start and end data oracle matched. The fixture recorded two intentional moderation audit entries and zero other Messaging writes, then stopped cleanly.

| Exact local receipt | SHA-256 |
| --- | --- |
| Guarded shared older-message result | `7b22eae99a3e4c79deb201503cc00eccac80dd661f5c87ee3378d996ee83900b` |
| Shared moderation audit receipt | `e49aea0ca4cf749428b509e9265d8ae0e637c3ab323243e19488c0ac66362d8d` |
| Canonical migration manifest | `b37dfac6bc048a6471be314741401c88edd79a0feb684604ee41f3edbfe314d5` |

The protected role journey and the standard Docker replay and lint remain open. Admin search-to-context for older bodies and the WebKit pressed-control regression each continue through their existing owners.
