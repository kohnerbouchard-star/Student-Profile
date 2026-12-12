import { createElement } from "../../components/dom.js";
import { HEADLINE_UNAVAILABLE, safeText } from "./NewsEventsViewHelpers.js";

function publicationContent(publication) {
  const { headline, explanation, postedAt, playerAvailable } = publication;
  return createElement("article", {
    className: "admin-news-events__bulletin",
    children: [
      createElement("h4", { text: safeText(headline, "Headline unavailable", headline.length) }),
      createElement("p", {
        children: ["Posted ", createElement("time", {
          attrs: { datetime: postedAt },
          text: `${postedAt.slice(0, 10)} ${postedAt.slice(11, -1)} UTC`,
        })],
      }),
      createElement("p", {
        text: playerAvailable ? "Included in the active Player News feed when checked."
          : "Outside the active Player News feed when checked.",
      }),
      createElement("p", {
        className: "admin-news-events__bulletin-body",
        text: safeText(explanation, "Story text unavailable", explanation.length),
      }),
    ],
  });
}

export function createPublicationSection(readPublication) {
  const status = createElement("p", { attrs: { role: "status", "aria-atomic": "true" } });
  const content = createElement("div");
  const check = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    text: "Check publication again",
  });
  const element = createElement("section", {
    className: "admin-news-events__publication",
    attrs: { "aria-label": "Stored class bulletin" },
    children: [createElement("h3", { text: "Stored class bulletin" }), check, status, content],
  });
  const controller = new AbortController();
  let pending = false;
  let hasPublication = false;

  async function load() {
    if (pending || controller.signal.aborted) return;
    pending = true;
    check.setAttribute("aria-disabled", "true");
    status.textContent = hasPublication ? "Checking the stored bulletin again…" : "Loading stored bulletin…";
    status.dataset.state = "loading";
    try {
      const publication = await readPublication(controller.signal);
      if (controller.signal.aborted) return;
      hasPublication = publication.state === "recorded";
      content.replaceChildren(...(hasPublication ? [publicationContent(publication)] : []));
      status.dataset.state = hasPublication ? "ready" : "unavailable";
      status.textContent = hasPublication ? "Stored bulletin checked." : HEADLINE_UNAVAILABLE;
      check.textContent = "Check publication again";
    } catch (error) {
      if (controller.signal.aborted) return;
      const retryable = error?.retryable === true;
      if (!retryable) {
        hasPublication = false;
        content.replaceChildren();
        check.hidden = true;
      }
      status.dataset.state = hasPublication ? "stale" : "failed";
      status.textContent = hasPublication
        ? "Couldn’t refresh the bulletin. Showing the last checked content and feed status."
        : !retryable && error?.userMessage ? error.userMessage : "We couldn’t load the headline and story text.";
      check.textContent = "Retry loading bulletin";
    } finally {
      pending = false;
      if (!controller.signal.aborted) check.removeAttribute("aria-disabled");
    }
  }

  check.addEventListener("click", load);
  return { element, load, close: () => controller.abort() };
}
