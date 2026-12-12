import { renderChronicleHistorySkeleton } from "../components/route-skeletons.js";
import { renderStatusPill } from "../components/ui.js";
import { escapeHtml } from "../core/format.js";
import { renderChronicleTime, renderRecordedStoryChoice } from "../features/chronicle/chronicle-choice-view.js";
import { renderDeliveryEffects } from "../features/chronicle/chronicle-delivery-effects-view.js";
import { canReadPendingStoryChoices, chronicleLaneKey, INITIAL_CHRONICLE_VIEW } from "../features/chronicle/chronicle-read-model.js";

function renderChoice(choice, index) {
  return `<li>
    <article class="player-terminal-panel player-terminal-chronicle-record">
      ${renderRecordedStoryChoice(choice, { detailsId: `chronicle-choice-details-${index}` })}
    </article>
  </li>`;
}

function renderDelivery(delivery) {
  const recordTimes = [["Seen", delivery.seenAt], ["Acknowledged", delivery.acknowledgedAt], ["Dismissed", delivery.dismissedAt]];
  const deliveryId = escapeHtml(delivery.deliveryId);
  return `<li>
    <article class="player-terminal-panel player-terminal-chronicle-record" data-chronicle-delivery-card="${deliveryId}">
      <header class="player-terminal-chronicle-record-heading">
        <div><h3 id="chronicle-delivery-${deliveryId}" tabindex="-1">${escapeHtml(delivery.title)}</h3><p>Delivered ${renderChronicleTime(delivery.deliveredAt)}</p></div>
        ${delivery.awaitingAcknowledgement ? renderStatusPill("Awaiting acknowledgement", "amber") : ""}
      </header>
      ${delivery.summary ? `<p class="player-terminal-chronicle-summary">${escapeHtml(delivery.summary)}</p>` : ""}
      ${recordTimes.map(([label, time]) => time ? `<p class="player-terminal-chronicle-outcome">${label} ${renderChronicleTime(time)}</p>` : "").join("")}
      ${renderDeliveryEffects(delivery.deliveryId)}
    </article>
  </li>`;
}

function viewButton(attribute, value, selected, label) {
  return `<button class="player-terminal-secondary-button" id="chronicle-${attribute}-${value}" type="button" data-chronicle-${attribute}="${value}" aria-pressed="${value === selected}">${label}</button>`;
}

function renderPendingChoices({ pendingChoices, unavailablePresentation }) {
  const records = pendingChoices.map(({ contractKey, title }) => `<li>
    <article class="player-terminal-panel player-terminal-chronicle-record">
      <header class="player-terminal-chronicle-record-heading">
        <h3>${escapeHtml(title)}</h3>
        <button class="player-terminal-secondary-button" type="button" data-player-contract-select="${escapeHtml(contractKey)}"
          aria-label="${escapeHtml(`Continue ${title} in Contracts`)}">Continue in Contracts</button>
      </header>
    </article>
  </li>`).join("");
  const incomplete = unavailablePresentation ? `<div class="player-terminal-panel player-terminal-chronicle-record" role="status">
    <p>Some accepted Story choices could not be loaded.</p>
    <button class="player-terminal-secondary-button" type="button" data-chronicle-retry>Retry this section</button>
  </div>` : "";
  if (!records) return incomplete || '<p class="player-terminal-panel player-terminal-inline-empty">No accepted Story choices await a first response.</p>';
  return `<ul class="player-terminal-chronicle-records" role="list" aria-label="Pending Story choices">${records}</ul>${incomplete}`;
}

function historyContent(view, lane, canReadPending) {
  if (view.section === "pending" && !canReadPending) {
    return '<p class="player-terminal-panel player-terminal-inline-empty" role="status">Pending Story choices are unavailable.</p>';
  }
  if (!lane.page) {
    if (!lane.error) return renderChronicleHistorySkeleton(view.section);
    return `<section class="player-terminal-panel player-terminal-chronicle-record" role="alert">
      <h3>This section could not be loaded</h3><p>${escapeHtml(lane.error)}</p>
      <button class="player-terminal-secondary-button" id="chronicle-retry" type="button" data-chronicle-retry>Retry this section</button>
    </section>`;
  }
  if (view.section === "pending") return renderPendingChoices(lane.page);
  const deliveries = view.section === "deliveries";
  const rows = deliveries ? lane.page.deliveries : lane.page.choices;
  const title = deliveries ? "Story deliveries" : "Saved Story decisions";
  const empty = deliveries ? (lane.page.nextCursor ? "Look for older deliveries on the next page."
    : view.filter === "required" ? "No Story deliveries await acknowledgement." : "No Story deliveries have been recorded yet.")
    : "No Story decisions have been recorded yet.";
  return `${rows.length
    ? `<ol class="player-terminal-chronicle-records" role="list" aria-label="${title}">${rows.map(deliveries ? renderDelivery : renderChoice).join("")}</ol>`
    : `<p class="player-terminal-panel player-terminal-inline-empty">${empty}</p>`}
    <p class="player-terminal-chronicle-pagination-message" data-chronicle-pagination-message role="status">${escapeHtml(lane.error || (lane.loading ? "Refreshing history…" : ""))}</p>
    ${lane.page.nextCursor ? `<button class="player-terminal-secondary-button" id="chronicle-load-more" type="button" data-chronicle-load-more ${lane.loading ? "disabled" : ""}>Load more ${deliveries ? "deliveries" : "decisions"}</button>` : ""}`;
}

export function renderChroniclePage(data) {
  const view = data.storyChronicleView ?? INITIAL_CHRONICLE_VIEW;
  const lane = view.lanes[chronicleLaneKey(view)] ?? {};
  const canReadPending = canReadPendingStoryChoices(data.capabilities);
  return `<section class="player-terminal-page player-terminal-chronicle-page" data-page="chronicle">
    <header class="player-terminal-page-heading">
      <div><h2 tabindex="-1">Chronicle</h2><p>Revisit your recorded Story choices and deliveries.</p></div>
      <button class="player-terminal-secondary-button" id="chronicle-refresh" type="button" data-chronicle-refresh ${lane.loading ? "disabled" : ""}>Refresh this section</button>
    </header>
    <div class="player-terminal-chronicle-controls" role="group" aria-label="Chronicle views">
      ${viewButton("section", "choices", view.section, "Saved choices")}
      ${viewButton("section", "deliveries", view.section, "Story deliveries")}
      ${canReadPending ? viewButton("section", "pending", view.section, "Pending choices") : ""}
    </div>
    ${view.section === "deliveries" ? `<div class="player-terminal-chronicle-controls" role="group" aria-label="Delivery filters">
      ${viewButton("filter", "all", view.filter, "All deliveries")}
      ${viewButton("filter", "required", view.filter, "Acknowledgement required")}
    </div>` : ""}
    ${historyContent(view, lane, canReadPending)}
  </section>`;
}
