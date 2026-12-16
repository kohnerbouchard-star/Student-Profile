window.createLoginAccountEnrollment = function createLoginAccountEnrollment(ownerScope) {
  "use strict";

  const {
    text, runtime, clearMessage, showMessage, constants, SIGNUP_PENDING_KEY,
    CONTINUATION_HANDLE_PATTERN, validateStaffPassword, setFormBusy, api, errorMessage, setMode,
    clearAdminState, persistSafeAdminStatus, renderGameSelection,
  } = ownerScope;


  let recoveryVersion = 0;
  let recoveryPending = false;

  function adminSignInMessage(result) {
    const code = result?.code || result?.error?.code;
    if (result?.status === 429 || code === "authentication_temporarily_locked") {
      const wait = Number(result?.retryAfterSeconds);
      return wait > 0 && wait <= 86400
        ? errorMessage({ retryAfterSeconds: wait }, "Too many sign-in attempts.")
        : "Too many sign-in attempts. Try again later.";
    }
    switch (code) {
      case "invalid_staff_credentials":
      case "invalid_login_input": return "Check your admin email and password.";
      case "staff_email_verification_required": return "Verify your email address before signing in.";
      case "staff_recovery_restricted": return "Finish account recovery before signing in.";
      case "staff_authorization_outdated": return "Ask your administrator to review your access.";
      case "staff_mfa_required":
        switch (result.verificationReason) {
          case "status": return "We couldn’t confirm verification. Sign in again.";
          case "setup": return "We couldn’t confirm authenticator setup. Sign in again.";
          case "cancel": return "Verification canceled. Sign in again when you’re ready.";
          case "exit": return "We couldn’t confirm sign-out. Close this browser before sharing this device.";
          default: return "Sign in again to finish two-step verification.";
        }
      case "staff_session_refresh_failed": return "Your access changed. Sign in again.";
      case "staff_login_unavailable": return "Staff sign-in is unavailable. Try again later.";
    }
    return result?.status === 0
      ? "Check your connection and try signing in again."
      : "We couldn’t confirm sign-in. Try again.";
  }

  function dismissPasswordReset() {
    recoveryVersion += 1;
    clearMessage(runtime.document.getElementById("adminResetMessage"));
  }

  async function requestAdminPasswordReset() {
    const button = runtime.document.getElementById("forgotAdminAccessCode");
    if (!button || recoveryPending || button.disabled) return;
    const version = ++recoveryVersion;
    const email = text("adminEmail");
    const node = runtime.document.getElementById("adminResetMessage");
    const loginMessage = runtime.document.getElementById("adminMessage");
    if (!loginMessage?.dataset?.retryCountdownActive) clearMessage(loginMessage);
    clearMessage(node);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showMessage(node, "Enter your admin email address first.", "bad");
      runtime.document.getElementById("adminEmail")?.focus();
      return;
    }
    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = constants();
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      showMessage(node, "Password reset is unavailable. Contact support.", "bad");
      return;
    }

    const idleLabel = button.textContent;
    const controller = new AbortController();
    const timeout = runtime.setTimeout(() => controller.abort(), 15000);
    const current = () => recoveryVersion === version && text("adminEmail") === email &&
      !runtime.document.getElementById("adminLoginStep")?.classList.contains("hidden");
    recoveryPending = true;
    button.setAttribute("aria-disabled", "true");
    button.setAttribute("aria-busy", "true");
    button.textContent = "Request in progress";
    const pendingMessage = "Requesting a reset link…";
    showMessage(node, pendingMessage);
    const unconfirmed = "We couldn’t confirm the request. Check your inbox before trying again.";
    try {
      const redirectTo = new URL("auth/reset-password.html", runtime.document.baseURI).href;
      const response = await runtime.fetch(
        `${String(SUPABASE_URL).replace(/\/+$/, "")}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY },
          body: JSON.stringify({ email }),
          cache: "no-store",
          signal: controller.signal
        }
      );
      if (!current()) return;
      if (response.ok) {
        showMessage(node, "If this email matches an admin account, check your inbox and spam folder for a reset link.");
      } else if (response.status === 429) {
        showMessage(node, "Too many requests. Check your inbox or try again later.", "bad");
      } else if (response.status >= 500 || response.status === 408) {
        showMessage(node, unconfirmed, "bad");
      } else {
        showMessage(node, "We couldn’t request a reset link. Check your email address or contact support.", "bad");
      }
    } catch (_) {
      if (current()) showMessage(node, unconfirmed, "bad");
    } finally {
      runtime.clearTimeout(timeout);
      recoveryPending = false;
      button.textContent = idleLabel;
      button.removeAttribute("aria-busy");
      button.removeAttribute("aria-disabled");
      if (!current()) {
        if (recoveryVersion === version && node?.textContent === pendingMessage) clearMessage(node);
      } else if (runtime.document.activeElement === button) {
        node.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function readPendingSignup() {
    try {
      const value = JSON.parse(runtime.sessionStorage.getItem(SIGNUP_PENDING_KEY) || "null");
      return value && CONTINUATION_HANDLE_PATTERN.test(String(value.handle || ""))
        ? value
        : null;
    } catch (_) {
      return null;
    }
  }

  function savePendingSignup(verification) {
    const handle = String(verification?.continuationHandle || "");
    if (!CONTINUATION_HANDLE_PATTERN.test(handle)) return null;
    const record = {
      handle,
      maskedEmail: String(verification?.maskedEmail || "your email address").slice(0, 400),
      expiresAt: String(verification?.expiresAt || ""),
      storedAt: new Date().toISOString()
    };
    runtime.sessionStorage.setItem(SIGNUP_PENDING_KEY, JSON.stringify(record));
    return record;
  }

  function showVerificationFace(record) {
    runtime.document.getElementById("createAccountStep")?.classList.add("hidden");
    runtime.document.getElementById("createVerificationStep")?.classList.remove("hidden");
    const email = runtime.document.getElementById("createVerificationEmail");
    if (email) email.textContent = String(record?.maskedEmail || "your email address");
  }

  function restorePendingSignupView() {
    const record = readPendingSignup();
    if (record) showVerificationFace(record);
    else {
      runtime.document.getElementById("createVerificationStep")?.classList.add("hidden");
      runtime.document.getElementById("createAccountStep")?.classList.remove("hidden");
    }
  }

  async function handleCreateAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const node = runtime.document.getElementById("createMessage");
    const input = {
      email: text("createEmail"),
      displayName: text("createDisplayName"),
      password: String(runtime.document.getElementById("createAccessCode")?.value || ""),
      confirmation: String(runtime.document.getElementById("confirmAccessCode")?.value || "")
    };
    clearMessage(node);
    if (!input.email || !input.displayName || !input.password || !input.confirmation) {
      showMessage(node, "Complete every account field.", "bad");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      showMessage(node, "Enter a valid Teacher/Admin Email.", "bad");
      return;
    }
    const passwordError = validateStaffPassword(input.password);
    if (passwordError) {
      showMessage(node, passwordError, "bad");
      return;
    }
    if (input.password !== input.confirmation) {
      showMessage(node, "Password confirmation does not match.", "bad");
      return;
    }
    setFormBusy(form, true, "Creating account...");
    try {
      const signup = await api().callStaffSignupApi?.(input);
      if (!signup?.ok) {
        showMessage(node, errorMessage(signup, "Staff account signup failed."), "bad");
        return;
      }
      const record = savePendingSignup(signup.verification);
      form.reset();
      showVerificationFace(record || { maskedEmail: input.email });
      showMessage(
        runtime.document.getElementById("verificationMessage"),
        String(signup.message || "Check your email. If you already have an account, sign in instead.")
      );
    } catch (error) {
      showMessage(node, errorMessage(error, "The account could not be created."), "bad");
    } finally {
      setFormBusy(form, false);
    }
  }

  async function resendCreateVerification() {
    const record = readPendingSignup();
    const node = runtime.document.getElementById("verificationMessage");
    if (!record) {
      showMessage(node, "Start account creation again to request verification.", "bad");
      return;
    }
    const button = runtime.document.getElementById("resendCreateVerification");
    if (button) button.disabled = true;
    try {
      const result = await api().callStaffSignupResendApi?.(record.handle);
      showMessage(node, result?.ok
        ? String(result.message || "If verification is pending, a new email will be sent when allowed.")
        : errorMessage(result, "The verification email could not be requested."), result?.ok ? "ok" : "bad");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function cancelCreateVerification() {
    const record = readPendingSignup();
    if (record) await api().callStaffSignupCancelApi?.(record.handle).catch?.(() => null);
    runtime.sessionStorage.removeItem(SIGNUP_PENDING_KEY);
    restorePendingSignupView();
    runtime.document.getElementById("createForm")?.reset();
  }

  function backFromCreateVerification() {
    setMode("admin");
    showMessage(runtime.document.getElementById("adminMessage"), "Sign in after confirming your email address.");
  }

  function returnFromVerification(result) {
    if (result?.code !== "staff_mfa_required") return;
    const password = runtime.document.getElementById("adminAccessCode");
    if (!password || password.disabled) return;
    const pane = runtime.document.getElementById("adminPane");
    if (pane && !pane.classList.contains("active")) return;
    if (runtime.document.getElementById("adminLoginStep")?.classList.contains("hidden")) return;
    password.value = "";
    showMessage(runtime.document.getElementById("adminMessage"), adminSignInMessage(result), "bad");
    password.focus?.();
  }

  function showAdminExit(confirmed) {
    clearAdminState();
    const message = confirmed ? "You’ve signed out of Admin."
      : "We couldn’t confirm sign-out. Close this browser before sharing this device.";
    showMessage(runtime.document.getElementById("adminMessage"), message, confirmed ? "ok" : "bad");
    runtime.document.getElementById("adminEmail")?.focus();
  }

  async function resumeAdminSession() {
    const params = new URLSearchParams(runtime.location.search);
    const reason = params.get("reason");
    if (params.get("mode") !== "admin" || ["signed-out", "sign-out-unconfirmed"].includes(reason)) return;
    const entry = ownerScope.adminEntryVersion;
    const status = await api().callAdminWebSessionStatus?.({
      isCurrent: () => entry === ownerScope.adminEntryVersion
    }).catch?.(() => null);
    if (entry !== ownerScope.adminEntryVersion) return;
    if (!status?.ok || status.session?.authenticated !== true) {
      clearAdminState();
      returnFromVerification(status);
      return;
    }
    if (!Array.isArray(status.activeGameSessions)) {
      showMessage(runtime.document.getElementById("adminMessage"), "We couldn’t load your games. Sign in again.", "bad");
      runtime.document.getElementById("adminEmail")?.focus();
      return;
    }
    persistSafeAdminStatus(status);
    const notice = reason === "game-unavailable"
      ? status.activeGameSessions.length
        ? "We couldn’t open that game. Choose a game to continue."
        : "That game is no longer available. You have no active games."
      : "";
    renderGameSelection(status.activeGameSessions, notice, notice ? "bad" : "ok");
    if (notice || reason === "select-game") {
      const first = runtime.document.querySelector("#adminGameList .game-row");
      (first || runtime.document.getElementById("createNewAdminGame"))?.focus();
    }
  }

  return {
    adminSignInMessage, returnFromVerification, showAdminExit,
    requestAdminPasswordReset, dismissPasswordReset, readPendingSignup, savePendingSignup, showVerificationFace,
    restorePendingSignupView, handleCreateAccount, resendCreateVerification, cancelCreateVerification,
    backFromCreateVerification, resumeAdminSession,
  };
};
