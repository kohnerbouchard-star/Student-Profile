# FRD-011 Admin World recovery and Player Loans repayment

Both routes were mounted from their installed entry points with synthetic authorized sessions and bilingual content. Baseline `9036ad7b064ec1ed4617d52f80b4c426dd76754f`.

## Admin World effect recovery

The recovery dialog clipped a long effect descriptor. Its body measured 302px client width against 655px scroll width at 320×568, and 478px against 663px at 1024×540. A World-owned wrap rule in `8857c53b66228c028bbc25c59bad48c3c6ec8d75` constrains the text in the existing confirmation dialog. At both sizes the respective client and scroll widths now match at 302px and 478px. The blocked Create Contract fixture retained its bilingual reason and offered no recovery control. The long descriptor exercised presentation only. [Recovery dialog owner](../../../../../admin/v2/src/routes/world-management/WorldManagementRoute.js) · [World styles](../../../../../admin/v2/styles/routes/world-management.css)

The supported Publish News recovery remained reachable, keyboard focus stayed inside the dialog, and Escape restored Recover with zero writes. Confirming issued one class-scoped idempotent fixture POST and refreshed the effect to Pending. Actual Chromium 200% zoom reduced the effective 1440px window to 720×406 with DPR 2. The dialog measured 478px for both client and scroll widths, with visible text and controls. The phone, short desktop and native zoom captures were visually reviewed. All 25 World route checks and the 40-case Admin shell browser suite passed with eight expected historical compatibility findings. [World route checks](../../../../../scripts/admin-v2-world-route.test.mjs) · [Mounted review](../../../../../scripts/admin-v2-browser-smoke.mjs)

## Player Loans repayment review

At 320×568 the repayment forecast had 264px client width and 1115px scroll width, and a historical receipt label had 156px client width and 1053px scroll width. The initial jump focused the repay-plan summary with the first installment below the compact navigation boundary. At 1024×540 the focus destination similarly left the first installment below the viewport.

Implementation `5e3051ce8962f14f8b8ae09e96b82e3bd98aab76` wraps long text in the Loans layout and centers the existing expandable forecast's focus destination. At 320×568 the forecast and receipt client widths now match their scroll widths at 264px and 156px, and the first installment is above compact navigation. At 1024×540 those widths match at 695px and 587px with the first installment in view. A wide 1440×900 case also passed. Review included locally rendered phone, short desktop and wide captures. [Loans styles](../../../../../player-terminal/css/player-terminal-finance-v2.css) · [Forecast focus](../../../../../player-terminal/src/core/player-terminal-actions.js) · [Mounted Loans](../../../../../player-terminal/tests/browser/player-loans-lifecycle.spec.mjs)

The 1.23 repayment draft survived jumping to the forecast. The tested same-origin fixture sent one scoped idempotent repayment and returned an updated 0.77 scheduled installment and a posted 1.23 receipt. The historic NRC 9,999,999,999,999,999.97 and the reversal remained separately readable. The full serial run of the Loans lifecycle and principal-progress browser specs passed all 20 cases. The Loans, CSS foundation and route refresh source checks passed, and the compact regression passed twice in each Chromium project. An initial concurrent browser launch ran out of local disk space, and the serial run passed all cases after space became available.

The connected class, payment, worker and device acceptance remains open. The next narrow and short responsive pair is Admin Messages moderation review and Player Inventory redemption review.
