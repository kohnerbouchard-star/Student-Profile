(() => {
  "use strict";

  const TOKEN_HASH_PATTERN = /^[A-Za-z0-9_-]{16,256}$/u;
  const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/u;
  const INVALID_REVIEW_LINK = "This authentication request is invalid, expired, or already used. Request a new email from Econovaria.";
  const REVIEW_TYPES = new Set(["signup", "magiclink"]);
  const button = document.getElementById("continueReview");
  const message = document.getElementById("reviewMessage");
  const intro = document.getElementById("reviewIntro");
  const title = document.getElementById("reviewTitle");
  const kicker = document.getElementById("reviewKicker");
  const params = new URLSearchParams(window.location.search);
  let tokenHash = String(params.get("token_hash") || "").trim();
  const reviewType = String(params.get("type") || "").trim().toLowerCase();
  const requestedProjectRefs = params.getAll("project_ref");
  const projectRef = (requestedProjectRefs[0] ?? "").trim().toLowerCase();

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

  const isMagicLink = reviewType === "magiclink";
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
    requestedProjectRefs.length > 1 ||
    (requestedProjectRefs.length === 1 && !PROJECT_REF_PATTERN.test(projectRef))
  ) {
    invalidateReview(INVALID_REVIEW_LINK);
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
      if (
        !response.ok || data?.ok !== true || data?.verified !== true || data.type !== reviewType ||
        typeof data.projectRef !== "string" || !PROJECT_REF_PATTERN.test(data.projectRef) ||
        (projectRef && projectRef !== data.projectRef)
      ) {
        let statusMessage = INVALID_REVIEW_LINK;
        if (response.status === 503 && data?.error?.code === "auth_review_cleanup_pending") {
          statusMessage = isMagicLink
            ? "Your sign-in link was verified, but we couldn’t close the temporary session. Return to administrator sign-in shortly."
            : "Your email was verified, but we couldn’t close the temporary session. Return to administrator sign-in shortly.";
        } else if (response.status >= 500) {
          statusMessage = "We couldn’t verify the request. Request a new email from Econovaria.";
        }
        invalidateReview(statusMessage);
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
