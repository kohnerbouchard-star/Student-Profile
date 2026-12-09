# AUDIT-20261208-05 admin-notifications

Status `IMPLEMENTED_NOT_MERGED` in [draft PR #1108](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108), owner `fix/audit-20261208-05-admin-notifications`, implementation commit `8d40acfafa6b790c038459d0917df04d61c8835c`. Parent intake `AUDIT-20261208`.

`AUDIT-20261208-05` Admin notifications tranche. The game Dashboard signals unconfigured notifications with explicit implementation status while keeping the existing compatibility payload. Native Admin Overview, the bell count and drawer distinguish an unavailable inbox from a configured empty or populated result.

The actual global and game route parity tests passed 10 cases. Focused Overview and Admin UX passed 70 cases. The independent Player notification suite passed 250 cases. The Admin browser fixture adds mounted coverage for both configured and unavailable states.

The Admin Shell Smoke failed at 1024px while opening the Inventory redemption drawer. The compact sidebar remounted during Store loading and moved the redemption button, leaving Logout at its earlier position. The smoke now clicks within the settled fixture Store route and retains the real pointer, approval, CSRF and refresh assertions. Five consecutive pinned Linux Chromium runs on Node 22.23.1 passed at desktop, compact and narrow widths. The separate Admin v2 browser suite passed 35 checks, including configured and unavailable notifications. All 394 Admin v2 unit tests and 10 frozen Admin API parity tests passed. [Failed exact-head smoke](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47961608469/job/147125139455)

The cumulative staging candidate combines the Admin notification runtime from `cc8f431da49d28d1cf0da761e21a8021bd8a3501` with the Campaign validation and recovery behavior from `1223f242186b775aef17d10964957595280842f5`. It preserves the exact Dashboard handler, notification UI files, Campaign migration and both mounted smoke scenarios. Fresh qualification must cover the combined Admin Edge source. [Exact-head verification](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108/checks)
