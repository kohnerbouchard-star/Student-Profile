(() => {
  "use strict";

  const runtimeConfig = window.EconovariaRuntimeConfig;
  if (!runtimeConfig) {
    throw new Error("ECONOVARIA_RUNTIME_CONFIG_NOT_INITIALIZED");
  }

  const SUPABASE_PUBLISHABLE_KEY = runtimeConfig.supabasePublishableKey;
  const PASSWORD_RESET_API_URL = runtimeConfig.passwordResetApiUrl;
  const USES_RECOVERY_BFF = PASSWORD_RESET_API_URL === "/api/password-reset";
  const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/u;
  const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u;
  const INVALID_RESET_LINK = "This password recovery link is invalid or has expired. Request a new email from the administrator login page.";
  const RESET_NOT_CONFIRMED = "We couldn’t confirm the password update. Contact your administrator before trying again.";
  const PASSWORD_MIN_LENGTH = 15;
  const PASSWORD_MAX_LENGTH = 128;
  const form = document.getElementById("resetPasswordForm");
  const message = document.getElementById("resetMessage");
  const intro = document.getElementById("resetIntro");
  const mfaForm = document.getElementById("recoveryMfaForm");
  let busy = false;
  let closed = false;

  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  let accessToken = String(
    hash.get("access_token") || query.get("access_token") || ""
  ).trim();
  const recoveryType = String(hash.get("type") || query.get("type") || "").trim();
  const explicitProjectRefs = [...hash.getAll("project_ref"), ...query.getAll("project_ref")];
  const runtimeProjectRef = String(runtimeConfig.projectRef || "").trim().toLowerCase();
  const projectRef = (explicitProjectRefs[0] ?? runtimeProjectRef).trim().toLowerCase();
  const authError = ["error", "error_code", "error_description"].some((key) => hash.has(key) || query.has(key));

  let systemGrant = String(hash.get("recovery_grant") || "");
  let systemTokenHash = String(hash.get("token_hash") || "");
  let systemFactor = "";
  let systemSlot = "primary";
  const systemForm = document.getElementById("systemRecoveryForm");
  const systemBegin = document.getElementById("beginSystemRecovery");

  function clearSystemSetup() {
    systemFactor = "";
    systemForm.reset();
    systemForm.hidden = true;
    systemBegin.hidden = true;
    document.getElementById("systemRecoveryQr").removeAttribute("src");
    document.getElementById("systemRecoverySecret").textContent = "";
  }
  async function systemCall(operation, fields = {}) {
    if (!USES_RECOVERY_BFF) throw new Error("Unsupported recovery origin");
    const response = await fetch(`${PASSWORD_RESET_API_URL}?operation=recovery-${operation}`, {
      method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${accessToken}`},
      body:JSON.stringify({projectRef,grant:systemGrant,...fields}),credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
    });
    const data = await response.json();
    if (closed) return null;
    if (!response.ok || data.ok !== true) {
      if (data?.error?.code === "mfa_verification_failed") { setMessage("The code was not accepted. Enter the current code and try again.",true); return null; }
      throw Error("Recovery unavailable");
    }
    return data;
  }
  async function showSystemSetup(slot) {
    clearSystemSetup();
    const data = await systemCall("enroll",{slot});
    if (!data || closed) return;
    systemSlot=slot; systemFactor=data.factor.handle;
    const primary = slot === "primary";
    const qr = document.getElementById("systemRecoveryQr");
    qr.src = data.factor.qrCode;
    qr.alt = primary ? "Replacement authenticator setup QR code" : "Backup authenticator setup QR code";
    systemForm.querySelector("button[type='submit']").textContent = primary
      ? "Verify replacement authenticator" : "Verify backup authenticator";
    document.getElementById("systemRecoverySecret").textContent=data.factor.secret;
    document.getElementById("systemRecoveryInstructions").textContent = primary
      ? "Scan this QR code with your replacement authenticator or enter the setup key. Then enter the six-digit code."
      : "Use a backup authenticator you keep separately. Scan this new QR code or enter the setup key. Then enter the six-digit code from that app.";
    intro.textContent="Your account stays restricted until recovery finishes.";
    setMessage(primary ? "Email verified." : "Replacement authenticator verified.");
    systemForm.hidden=false;
    systemForm.elements.code.focus();
  }
  function showPasswordAfterSetup() {
    clearSystemSetup();
    form.hidden = false;
    intro.textContent = "Use 15 to 128 characters with uppercase and lowercase letters, a number and a symbol.";
    setMessage("Both authenticators verified. Choose your new password.");
    form.elements.password.focus();
  }
  systemBegin.addEventListener("click",async()=>{
    if (busy || closed) return;
    busy=true; systemBegin.disabled=true;
    try {
      const response=await fetch("/api/password-reset?operation=verify-auth",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({projectRef,type:"recovery",tokenHash:systemTokenHash}),
        credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
      });
      const verified=await response.json();
      if(closed) return;
      systemTokenHash="";
      if (!response.ok || verified?.ok !== true || verified.verified !== true || verified.type !== "recovery" ||
        verified.projectRef !== projectRef || !isRecoveryBearer(verified.accessToken)) throw new Error("Invalid email verification");
      accessToken=verified.accessToken;
      const state=await systemCall("claim");
      if(!state || state.setupInterrupted) throw Error("Setup interrupted");
      if(state.primaryVerified && state.backupVerified) showPasswordAfterSetup();
      else await showSystemSetup(state.primaryVerified ? "backup" : "primary");
    } catch { if(!closed) endRecovery("Recovery could not continue. Contact the system operator for a fresh recovery attempt."); }
    finally { busy=false; }
  });
  systemForm.addEventListener("submit",async event=>{
    event.preventDefault();
    if(busy || closed || systemForm.hidden) return;
    busy=true;
    const code=systemForm.elements.code.value.trim();
    systemForm.elements.code.value="";
    try {
      const verified=await systemCall("verify",{slot:systemSlot,factorHandle:systemFactor,code});
      if (!verified || closed) return;
      if (!isRecoveryBearer(verified.accessToken)) throw new Error("Invalid recovery bearer");
      accessToken = verified.accessToken;
      if(systemSlot==="primary") await showSystemSetup("backup");
      else showPasswordAfterSetup();
    } catch { if(!closed) endRecovery("Recovery remains restricted. Contact the system operator if setup was interrupted."); }
    finally { busy=false; }
  });

  function isRecoveryBearer(value) {
    return typeof value === "string" && JWT_PATTERN.test(value);
  }

  function setMessage(text, isError = false) {
    message.textContent = String(text || "");
    message.classList.toggle("is-error", isError);
  }

  function clearRecoveryUrl() {
    hash.delete("access_token");
    hash.delete("recovery_grant");
    hash.delete("token_hash");
    query.delete("access_token");
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  function endRecovery(text) {
    accessToken = "";
    systemGrant = systemTokenHash = "";
    clearSystemSetup();
    closed = true;
    form.reset();
    mfaForm.reset();
    form.hidden = mfaForm.hidden = true;
    setMessage(text, true);
  }
  window.addEventListener("pagehide", () => endRecovery("Request a fresh recovery email to continue."));
  document.getElementById("recoveryMfaUnavailable").addEventListener("click", () =>
    endRecovery("Contact your administrator for verified account recovery. Do not remove or replace an authenticator yourself."));

  async function recoveryMfa(operation, fields = {}) {
    if (!USES_RECOVERY_BFF) throw new Error("Recovery MFA requires the hosted recovery page.");
    const response = await fetch(`${PASSWORD_RESET_API_URL}?operation=${operation}`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ projectRef, ...fields }), credentials: "same-origin",
      cache: "no-store", redirect: "error", referrerPolicy: "no-referrer"
    });
    const data = await response.json();
    if (closed) return null;
    if (!response.ok || data?.ok !== true) {
      if (data?.error?.code === "mfa_verification_failed") {
        setMessage("The authenticator code is invalid or expired.", true);
      } else if (response.status === 401) {
        endRecovery("Recovery expired. Request a fresh recovery email.");
      } else {
        setMessage("Recovery verification is unavailable. Request a fresh recovery email or contact your administrator.", true);
      }
      return null;
    }
    return data;
  }

  async function showMfa() {
    form.reset();
    form.hidden = true;
    const data = await recoveryMfa("mfa-status").catch(() => {
      endRecovery("Recovery verification could not be loaded. Contact your administrator or request a fresh recovery email.");
      return null;
    });
    if (!data) return endRecovery(message.textContent);
    if (!data.factors?.length) return endRecovery("No verified authenticator is available. Contact your administrator for verified account recovery.");
    mfaForm.elements.factorHandle.replaceChildren();
    for (const factor of data.factors) {
      const option = document.createElement("option");
      option.value = factor.handle;
      option.textContent = factor.friendlyName;
      mfaForm.elements.factorHandle.append(option);
    }
    mfaForm.hidden = false;
    setMessage("Verify an authenticator for this account before choosing your new password.");
    mfaForm.elements.code.focus();
  }

  mfaForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || closed || !accessToken) return;
    busy = true;
    const button = mfaForm.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      const data = await recoveryMfa("mfa-verify", {
        factorHandle: mfaForm.elements.factorHandle.value, code: mfaForm.elements.code.value.trim()
      });
      if (!data) return;
      if (!isRecoveryBearer(data.accessToken)) {
        return endRecovery("We couldn’t confirm authenticator verification. Request a fresh recovery email.");
      }
      accessToken = data.accessToken;
      mfaForm.hidden = true;
      form.hidden = false;
      setMessage("Authenticator verified. Choose your new password.");
      form.elements.password.focus();
    } catch (_) { if (!closed) setMessage("Could not verify the authenticator. Try again or contact your administrator.", true); }
    finally { busy = false; button.disabled = false; mfaForm.elements.code.value = ""; }
  });

  function validatePassword(password) {
    if (password.length < PASSWORD_MIN_LENGTH) {
      return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
    }
    if (password.length > PASSWORD_MAX_LENGTH) {
      return `Password must be no more than ${PASSWORD_MAX_LENGTH} characters.`;
    }
    if (!/[A-Z]/.test(password)) return "Password must include an uppercase letter.";
    if (!/[a-z]/.test(password)) return "Password must include a lowercase letter.";
    if (!/[0-9]/.test(password)) return "Password must include a number.";
    if (!/[^A-Za-z0-9\s]/.test(password)) return "Password must include a symbol.";
    if (/[\u0000-\u001f\u007f]/.test(password)) {
      return "Password cannot contain control characters.";
    }
    return "";
  }

  clearRecoveryUrl();
  if (authError) {
    intro.textContent = "This recovery link could not be used.";
    endRecovery(INVALID_RESET_LINK);
    return;
  }

  if (systemGrant) {
    if (!USES_RECOVERY_BFF || explicitProjectRefs.length !== 1 || explicitProjectRefs[0] !== projectRef ||
      !PROJECT_REF_PATTERN.test(projectRef) || (recoveryType && recoveryType !== "recovery") ||
      !/^[A-Za-z0-9_-]{43}$/u.test(systemGrant) || !/^[A-Za-z0-9_-]{16,256}$/u.test(systemTokenHash)) {
      endRecovery("This approved recovery link is invalid.");
      return;
    }
    form.hidden=true; systemBegin.hidden=false;
    setMessage("Continue to verify your email and set up replacement authenticators.");
  } else {
    if (!isRecoveryBearer(accessToken) || (recoveryType && recoveryType !== "recovery") ||
      explicitProjectRefs.length > 1 || !PROJECT_REF_PATTERN.test(projectRef) ||
      (!USES_RECOVERY_BFF && projectRef !== runtimeProjectRef)) {
      intro.textContent = "A valid one-time recovery link is required.";
      endRecovery(INVALID_RESET_LINK);
      return;
    }
    form.hidden = false;
    setMessage("Choose a new administrator password.");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || closed || form.hidden) return;

    const password = String(form.elements.password.value || "");
    const confirmPassword = String(form.elements.confirmPassword.value || "");
    const button = form.querySelector("button[type='submit']");
    const policyError = validatePassword(password);

    if (policyError) return setMessage(policyError, true);
    if (password !== confirmPassword) {
      return setMessage("Password confirmation does not match.", true);
    }
    if (!accessToken) {
      return setMessage("This password recovery link is invalid or expired.", true);
    }

    busy = true;
    button.disabled = true;
    button.textContent = "Updating Password...";

    try {
      const response = await fetch(systemGrant ? `${PASSWORD_RESET_API_URL}?operation=recovery-complete` : PASSWORD_RESET_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(!USES_RECOVERY_BFF ? { apikey: SUPABASE_PUBLISHABLE_KEY } : {}),
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          password,
          ...(USES_RECOVERY_BFF ? { projectRef } : {}),
          ...(systemGrant ? { grant: systemGrant } : {})
        }),
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer"
      });

      let data = null;
      try {
        data = await response.json();
      } catch (_) {}

      if (closed) return;
      const completed = response.ok && data?.ok === true && data.passwordReset === true && data.sessionsRevoked === true;
      if (systemGrant && !completed) return endRecovery("Recovery remains restricted. Contact the system operator to reconcile this attempt before trying again.");
      if (!completed) {
        const errorCode = response.ok ? null : data?.error?.code;
        if (errorCode === "staff_mfa_required") {
          if (USES_RECOVERY_BFF) return await showMfa();
          return endRecovery("This account needs authenticator verification. Request a fresh recovery email from the administrator sign-in page.");
        }
        if (response.status === 401) return endRecovery("Recovery expired. Request a fresh recovery email.");
        if (errorCode === "password_reset_security_transition_failed") {
          return endRecovery("Your password changed, but the account security update did not finish. Contact support before signing in.");
        }
        if (errorCode === "password_reset_session_revocation_failed") {
          return setMessage("We couldn’t revoke existing sessions. Your password was not changed.", true);
        }
        if (errorCode === "password_reset_failed") return setMessage("Your password could not be updated.", true);
        if (response.status >= 500 || response.ok) return endRecovery(RESET_NOT_CONFIRMED);
        return setMessage("The password reset request was not accepted.", true);
      }

      accessToken = "";
      systemGrant = "";
      systemTokenHash = "";
      clearSystemSetup();
      closed = true;
      form.reset();
      window.sessionStorage.removeItem("econovaria.admin.auth.v1");
      window.EconovariaAdminGameSelection?.clear?.();
      form.hidden = true;
      setMessage(
        "Password updated and existing administrator sessions revoked. Returning to sign-in."
      );

      window.setTimeout(() => {
        window.location.replace("../?mode=admin&reason=password-reset");
      }, 900);
    } catch (_) {
      if (closed) return;
      if (systemGrant) return endRecovery("Recovery remains restricted. Contact the system operator to reconcile this attempt before trying again.");
      endRecovery(RESET_NOT_CONFIRMED);
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "Update Password";
    }
  });
})();
