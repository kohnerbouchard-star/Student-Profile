(() => {
  "use strict";

  const TOKEN_HASH_PATTERN = /^[A-Za-z0-9_-]{16,256}$/u;
  const PROJECT_REFS = new Set([
    "eecvbssdvarfcykcfrny",
    "cgiukdjwicykrmtkhudh"
  ]);
  const REVIEW_TYPES = new Set(["signup", "magiclink"]);
  const CLEAN_PROJECT = "hyagywlfurjjscsfxhkr";
  const cleanPreview = /^https:\/\/econovaria-staging-clean-[a-z0-9]{9}-econovaria\.vercel\.app$/u
    .test(window.location.origin || "");
  const button = document.getElementById("continueReview");
  const message = document.getElementById("reviewMessage");
  const intro = document.getElementById("reviewIntro");
  const title = document.getElementById("reviewTitle");
  const kicker = document.getElementById("reviewKicker");
  // Staging links use a fragment so the token is absent from the initial
  // request, including any access check before the page loads.
  const params = new URLSearchParams(cleanPreview
    ? String(window.location.hash || "").slice(1)
    : window.location.search);
  let tokenHash = String(params.get("token_hash") || "").trim();
  const reviewType = String(params.get("type") || "").trim().toLowerCase();
  const projectRef = String(params.get("project_ref") || "").trim().toLowerCase();
  const reviewBound = cleanPreview
    ? !window.location.search && projectRef === CLEAN_PROJECT && [...params].length === 3 &&
      ["project_ref", "token_hash", "type"].every(field => params.getAll(field).length === 1)
    : (!projectRef || PROJECT_REFS.has(projectRef));

  function setMessage(text, isError = false) {
    if (!message) return;
    message.textContent = String(text || "");
    message.classList.toggle("is-error", isError);
  }

  function invalidateReview(text) {
    tokenHash = "";
    if (button) button.hidden = true;
    setMessage(text, true);
  }

  // Clean staging uses a magic link for a signup resend, never to sign in.
  const isMagicLink = !cleanPreview && reviewType === "magiclink";
  document.title = isMagicLink ? "Review Econovaria Sign-In" : "Confirm Econovaria Email";
  if (kicker) kicker.textContent = isMagicLink ? "Secure administrator sign-in" : "Administrator account verification";
  if (title) title.textContent = isMagicLink ? "Continue your secure sign-in" : "Confirm your email address";
  if (intro) intro.textContent = isMagicLink
    ? "Continue only if you requested this Econovaria administrator sign-in link."
    : "Continue only if you created this Econovaria administrator account.";
  if (button) button.textContent = isMagicLink ? "Continue Sign-In" : "Confirm Email Address";

  window.history.replaceState({}, document.title, window.location.pathname);

  if (
    !TOKEN_HASH_PATTERN.test(tokenHash) ||
    !REVIEW_TYPES.has(reviewType) ||
    !reviewBound
  ) {
    invalidateReview("This authentication request is invalid or has expired. Request a new email from Econovaria.");
    return;
  }

  if (button) button.hidden = false;
  setMessage("The request is ready. Continue only if you initiated it.");

  button?.addEventListener("click", async () => {
    if (!tokenHash || button.disabled) return;
    button.disabled = true;
    button.textContent = isMagicLink ? "Verifying Sign-In..." : "Confirming Email...";
    setMessage("Verifying the one-time authentication request.");

    try {
      const response = await window.fetch("/api/password-reset?operation=verify-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenHash, type: reviewType, projectRef }),
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
        referrerPolicy: "no-referrer"
      });

      let data = null;
      try { data = await response.json(); } catch (_) {}
      if (cleanPreview && response.ok && (data?.projectRef !== CLEAN_PROJECT || data?.type !== reviewType)) {
        invalidateReview("Invalid confirmation response. Request a new email from the staging application.");
        return;
      }
      if (cleanPreview && response.status === 503 && data?.error?.code === "auth_review_unavailable") {
        setMessage("Confirmation is temporarily unavailable. Try again later.", true);
        button.disabled = false;
        button.textContent = "Confirm Email Address";
        return;
      }
      if (!response.ok || data?.ok !== true || data?.verified !== true) {
        invalidateReview(data?.error?.message || "This authentication request is invalid, expired, or already used.");
        return;
      }

      tokenHash = "";
      if (button) button.hidden = true;
      if (intro) intro.textContent = isMagicLink
        ? "The secure sign-in request was verified."
        : "Your email address has been confirmed.";
      setMessage("Request verified. Returning to administrator sign-in.");
      window.setTimeout(() => {
        window.location.replace("../?mode=admin&reason=email-verified");
      }, 700);
    } catch (_) {
      setMessage("Could not verify the request. Check your connection and try again.", true);
      button.disabled = false;
      button.textContent = isMagicLink ? "Continue Sign-In" : "Confirm Email Address";
    }
  });
})();
