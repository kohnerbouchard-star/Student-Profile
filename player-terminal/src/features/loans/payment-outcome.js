import { ApiRequestError } from "../../api/errors.js";

// The payment RPC may cap the requested amount. Only the corresponding
// history entry can tell us how much was posted, and in which currency.
export function requireLoanPayment(response, loanId) {
  const row = response?.result;
  if (response?.ok !== true || response.refreshRequired !== true
    || typeof loanId !== "string" || !/^lon_[0-9a-f]{32}$/u.test(loanId)
    || row?.loan_key !== loanId || typeof row.payment_key !== "string"
    || !/^pay_[0-9a-f]{32}$/u.test(row.payment_key) || typeof row.replayed !== "boolean") {
    throw new ApiRequestError("Payment unconfirmed", { code: "INVALID_RESPONSE", endpointKey: "loanRepay" });
  }
}

export function loanPaymentState(state, loanId, response, { refreshFailed = false, draft, insufficientFunds = false } = {}) {
  return {
    ...state.ui,
    loanPayment: {
      session: state.data?.session, loanId, paymentId: response?.result?.payment_key,
      replayed: response?.result?.replayed, refreshFailed, draft, insufficientFunds,
    },
  };
}

export function currentPaymentReceipt(data, payment) {
  const lifecycle = data.loans?.lifecycle;
  if (!payment?.paymentId || !payment.session || payment.session !== data.session
    || lifecycle?.state !== "available" || data.resourceStatus?.loans?.state === "unavailable") return null;
  const matches = lifecycle.payments.items.filter(row => row.id === payment.paymentId && row.loanId === payment.loanId);
  return matches.length === 1 ? matches[0] : null;
}

export function focusLoanResponse(mount, state, button) {
  if (state.route !== "loans" || state.status !== "ready" || state.modal
    || state.ui.mobileMenuOpen || state.ui.notificationsOpen || !button) return;
  const panel = mount.querySelector("[data-player-loan-payment-outcome]");
  if (!panel || panel.closest("[inert]")) return;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: "center", behavior: "instant" });
}

export function openPaymentReceipt(mount, state) {
  if (state.route !== "loans" || state.status !== "ready" || state.modal || state.ui.mobileMenuOpen || state.ui.notificationsOpen) return;
  const row = currentPaymentReceipt(state.data, state.ui.loanPayment);
  if (!row || !/^pay_[0-9a-f]{32}$/u.test(row.id) || !/^lon_[0-9a-f]{32}$/u.test(row.loanId)) return;
  const group = mount.querySelector(`[data-player-loan-payment-history="${row.loanId}"]`);
  const receipt = group?.querySelector(`[data-loan-receipt="${row.id}"]`);
  if (!receipt) return;
  group.open = true;
  receipt.focus({ preventScroll: true });
  receipt.scrollIntoView({ block: "center", behavior: "instant" });
}
