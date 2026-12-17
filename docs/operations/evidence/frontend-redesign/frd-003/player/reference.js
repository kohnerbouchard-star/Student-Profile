import { icon } from "../../../../../../player-terminal/src/components/icons.js";
import {
  marketHistoryChart, normalizeMarketObservations,
} from "../../../../../../player-terminal/src/features/market/price-history.js";

const main = document.querySelector("main");
const dialog = document.querySelector("#review");
const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const minutes = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const stamp = Date.parse("2026-12-10T15:04:00Z");
const assets = [
  { ticker: "B111111111111111", mark: "NF", name: "Northreach Fabrication", country: "Northreach", industry: "Manufacturing", currency: "NRC", price: 24.8, delta: 2.48, holding: 20 },
  { ticker: "AURX", mark: "AS", name: "Aurora Spire Research and Instrumentation Cooperative", country: "Solvend", industry: "Technology", currency: "SVC", price: 58.04, delta: -1.12 },
  { ticker: "ELD", mark: "EC", name: "Eldoran Commercial Trust", country: "Eldoran", industry: "Finance", currency: "EDC", price: 730.1, delta: 0.21 },
  { ticker: "VAL", mark: "VW", name: "Valerion Water Systems", country: "Valerion", industry: "Utilities", currency: "VLC", price: 12.51, delta: 0 },
  { ticker: "SYND", mark: "SB", name: "신달리스 국제방송공사", country: "Syndalis", industry: "Media", currency: "SYC", price: 4.37, delta: -0.42 },
];
const nav = [
  ["dashboard", "Dashboard", "dashboard"],
  ["market", "Market", "market"],
  ["contracts", "Contracts", "contracts"],
];
const storyOptions = [
  { id: "prioritize", title: "Prioritize the clinic shipment", tradeoff: "Explain how you would account for the delay to other orders." },
  { id: "sequence", title: "Keep the published order", tradeoff: "Explain how you would make the existing schedule fair to the clinic." },
];

let route = "";
let activeTicker = assets[0].ticker;
let range = "all";
let filter = "";
let industry = "";
const tradeDrafts = new Map();
let storyState = "choice";
let storyDraft = { option: "", rationale: "" };

function price(value) {
  return number.format(value);
}

function variation(value) {
  if (!value) return '<small class="muted">0.00%</small>';
  const tone = value > 0 ? "positive" : "negative";
  const sign = value > 0 ? "+" : "−";
  return `<small class="${tone}">${sign}${price(Math.abs(value))}%</small>`;
}

function heading(title, description, extra = "") {
  return `<header class="page-head"><div><h1>${title}</h1><p>${description}</p></div>${extra}
    <small class="preview-label">Synthetic reference</small></header>`;
}

function dashboard() {
  return `${heading("Dashboard", "Northreach · 10 December 2026")}
  <div class="dashboard-grid">
    <section class="panel panel-pad objective" aria-labelledby="objective-title">
      <span class="caption">Current objective</span>
      <h2 class="display" id="objective-title">A difficult delivery</h2>
      <p class="muted">Review the Frostgate dispatch request and decide which shipment should leave first.</p>
      <div class="next">
        <a class="button primary" href="#contracts">Review the decision ${icon("chevronRight")}</a>
        <small>${icon("clock")} Due at 16:00 UTC</small>
      </div>
    </section>

    <section class="panel panel-pad resources" aria-labelledby="resources-title">
      <div class="panel-head"><h2 id="resources-title">Your resources</h2></div>
      <dl class="resource-list">
        <div><dt>Checking · Northreach</dt><dd>NRC 12,480.50</dd></div>
        <div><dt>Stock positions</dt><dd>3 holdings</dd></div>
        <div><dt>Inventory summary</dt><dd class="unknown">Temporarily unavailable</dd></div>
      </dl>
    </section>

    <div class="dashboard-lower">
      <section class="panel panel-pad" aria-labelledby="attention-title">
        <div class="panel-head"><h2 id="attention-title">Needs attention</h2><span class="chip caution">1 due</span></div>
        <ul class="divided">
          <li><h3>A difficult delivery</h3><p>Contract decision · Due 16:00 UTC</p><a class="link" href="#contracts">Open Contracts ${icon("chevronRight")}</a></li>
        </ul>
      </section>
      <section class="panel panel-pad" aria-labelledby="activity-title">
        <div class="panel-head"><h2 id="activity-title">Recent activity</h2></div>
        <ul class="divided">
          <li><h3>Northreach Fabrication</h3><p>Holding available · 20 shares</p><a class="link" href="#market">View in Market ${icon("chevronRight")}</a></li>
          <li><h3>Frostgate orientation</h3><p>Assignment completed · Recorded Dec 9</p></li>
        </ul>
      </section>
    </div>

    <figure class="panel panel-pad world-map">
      <img src="../../frd-004/assets/world-map-preview.webp" alt="" width="880" height="496" data-fallback-media>
      <p class="image-fallback" hidden>World map unavailable.</p>
      <figcaption><h2>Home region</h2><p class="muted">Northreach · Frostgate</p></figcaption>
    </figure>
  </div>`;
}

function chart(asset) {
  if (asset.ticker !== assets[0].ticker) {
    return `<div class="chart-empty"><h3>Recorded history unavailable</h3><p>The selected listing has a quote in this reference.</p></div>`;
  }
  const observations = normalizeMarketObservations([
    23.67, 23.73, 23.61, 23.87, 23.79, 23.95, 24.08, 24.05, 23.98, 24.11,
    24.22, 24.10, 24.2, 24.15, 24.35, 24.3, 24.39, 24.26, 24.32, 24.45,
    24.39, 24.27, 24.37, 24.52, 24.57, 24.45, 24.51, 24.64, 24.57, 24.71,
    24.68, 24.8,
  ].map((value, index) => ({
    tickIndex: 14100 + index,
    price: value,
    createdAt: new Date(stamp + (index + (index >= 16 ? 4 : 0)) * 60000).toISOString(),
  })));
  const view = marketHistoryChart(observations, range);
  const visible = observations.slice(-view.count);
  const start = new Date(visible[0].createdAt);
  const end = new Date(visible.at(-1).createdAt);
  const middle = new Date((start.getTime() + end.getTime()) / 2);
  const values = visible.map((entry) => entry.price);
  const high = Math.max(...values);
  const low = Math.min(...values);
  return `<figure class="chart-frame" aria-label="Recorded ${asset.currency} price observations">
    <div class="chart-body">
      <div class="price-labels"><small>${price(high)}</small><small>${price((high + low) / 2)}</small><small>${price(low)}</small></div>
      <svg class="plot" viewBox="0 0 720 260" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#68ddcd" stop-opacity=".25"/><stop offset="1" stop-color="#68ddcd" stop-opacity="0"/></linearGradient></defs>
        <path d="M18 18H702M18 130H702M18 242H702M18 18V242M360 18V242M702 18V242" stroke="#344955" vector-effect="non-scaling-stroke"/>
        <path d="${view.area}" fill="url(#fill)"/>
        <path d="${view.line}" fill="none" stroke="#68ddcd" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="time-labels"><small>${minutes.format(start)}</small><small>${minutes.format(middle)}</small><small>${minutes.format(end)} UTC</small></div>
    </div>
    <figcaption><span>${view.count} recorded observations</span><span class="gap">1 gap in loaded history</span><span class="proposed">Selected-asset refresh · Proposed</span></figcaption>
  </figure>`;
}

function selectedAsset() {
  return assets.find((asset) => asset.ticker === activeTicker);
}

function chartSection(asset) {
  return `<div class="asset-identity">
    <span class="entity-icon" aria-hidden="true">${asset.mark}</span>
    <div><p>${asset.ticker} · ${asset.country}</p><h2 id="asset-title">${asset.name}</h2><p>${asset.industry} · Listing currency ${asset.currency}</p></div>
  </div>
  <div class="asset-quote">
    <strong>${asset.currency} ${price(asset.price)}</strong>
    ${variation(asset.delta)}
    <small class="quote-time">${asset.ticker === assets[0].ticker ? "As of 15:39 UTC" : "Directory quote"}</small>
  </div>
  <div class="chart-toolbar">
    <h3>Price history</h3>
    <div class="segmented" role="group" aria-label="History range"
      ${asset.ticker === assets[0].ticker ? "" : "hidden"}>
      <button type="button" data-range="all" aria-pressed="${range === "all"}">All observations</button>
      <button type="button" data-range="recent" aria-pressed="${range === "recent"}">Last 24</button>
    </div>
    <button class="button ghost asset-picker" type="button" data-find-asset>${icon("search")} Find asset</button>
  </div>
  <div data-chart>${chart(asset)}</div>`;
}

function listingRows() {
  const term = filter.toLocaleLowerCase().trim();
  const visible = assets.filter((asset) => [asset.ticker, asset.name, asset.country].some(
    (value) => value.toLocaleLowerCase().includes(term),
  ) && (!industry || industry === asset.industry));
  return `<p class="result-count" role="status">${visible.length} ${visible.length === 1 ? "listing" : "listings"}</p>
    ${visible.length ? `<ul class="asset-list">${visible.map((asset) => `<li>
      <button class="asset-row" type="button" data-ticker="${asset.ticker}" aria-pressed="${activeTicker === asset.ticker}">
        <span class="row-symbol" aria-hidden="true">${asset.mark}</span>
        <span class="name"><strong>${asset.name}</strong><small>${asset.ticker}</small></span>
        <span class="number"><strong>${price(asset.price)}</strong><small>${asset.currency}</small>${variation(asset.delta)}</span>
      </button></li>`).join("")}</ul>` : '<p class="muted">No listings match these filters.</p>'}`;
}

function relatedContent(asset) {
  return `<section class="panel panel-pad"><div class="panel-head"><h2>Holding</h2></div>
      ${asset.holding ? `<p>${asset.holding} shares</p><small class="muted">${asset.currency} ${price(asset.price * asset.holding)} at last loaded price</small>` : '<p class="muted">No shares in this listing.</p>'}
    </section>
    <section class="panel panel-pad"><div class="panel-head"><h2>Related news</h2></div>
      ${asset.ticker === assets[0].ticker ? '<p>Frostgate opens a calibration workshop</p><small class="muted">Northreach · Dec 10</small>' : '<p class="muted">No related articles in this reference.</p>'}
    </section>`;
}

function market() {
  return `${heading("Market", "Browse listings, inspect recorded prices and review orders.", `<span class="chip caution">${icon("clock")} Last loaded</span>`)}
    <div class="market-grid">
      <section class="panel panel-pad asset-chart" aria-labelledby="asset-title" data-asset-chart>${chartSection(selectedAsset())}</section>
      <section class="panel panel-pad directory" aria-labelledby="directory-title">
        <div class="panel-head"><h2 id="directory-title">Asset directory</h2></div>
        <div class="row-grid">
          <label class="search-field"><span class="search-label">Search by company or ticker</span>
            <input type="search" placeholder="Search listings" data-search></label>
          <label class="search-field"><span class="search-label">Sector</span>
            <select data-industry><option value="">All sectors</option>
              ${assets.map((asset) => `<option>${asset.industry}</option>`).join("")}</select></label>
        </div>
        <div data-listings>${listingRows()}</div>
      </section>
      <section class="panel panel-pad trade" aria-labelledby="trade-title">
        <div class="panel-head"><h2 id="trade-title">Order entry</h2><span class="chip">Preview terms</span></div>
        <form data-trade>
          <label>Side<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label>
          <label>Shares<input name="quantity" type="number" min="1" step="1" placeholder="0" required /></label>
          <button class="button primary">Review order</button>
        </form>
        <p>Final price, account allocation and expiry appear on the authoritative review.</p>
      </section>
      <div class="related" data-related>${relatedContent(selectedAsset())}</div>
    </div>`;
}

function storyScene() {
  return `<figure class="story-scene">
    <div class="story-art">
      <img width="1080" height="720" src="../../frd-004/assets/northreach-cargo-pier.webp"
        srcset="../../frd-004/assets/northreach-cargo-pier-small.webp 630w, ../../frd-004/assets/northreach-cargo-pier.webp 1080w"
        sizes="(max-width: 635px) calc(100vw - 30px), 430px"
        alt="Two dock workers carry an insulated crate at a snowy pier" data-fallback-media>
      <p class="image-fallback" hidden>Scene illustration unavailable.</p>
    </div>
    <figcaption><span class="caption">Frostgate dispatch office</span>
      <h3>Leena Cho</h3><p>Dispatch coordinator</p>
    </figcaption>
  </figure>`;
}

function choice() {
  return `<span class="chip caution">${icon("clock")} Due 16:00 UTC</span>
    <h2 id="story-title">Which shipment should leave first?</h2>
    <p>One truck is ready to depart. Frostgate Clinic needs its supplies today, and several other businesses are already waiting.</p>
    <form data-story-form>
      <fieldset><legend>Choose a response</legend>
        ${storyOptions.map((option) => `<label class="option" for="${option.id}">
          <input id="${option.id}" type="radio" name="response" value="${option.id}" ${storyDraft.option === option.id ? "checked" : ""} required>
          <span><strong>${option.title}</strong><small>${option.tradeoff}</small></span></label>`).join("")}
      </fieldset>
      <label for="rationale">Your reasoning
        <textarea id="rationale" name="rationale" minlength="20" maxlength="4000" placeholder="Explain the tradeoff you would prioritize." required></textarea>
      </label>
      <details><summary>Requirements and deadline</summary><p>Choose one option and provide at least 20 characters of reasoning. When the contract expires, submission closes. Returning later keeps the reference draft open.</p></details>
      <div class="story-actions"><button class="button primary">Review decision</button>
        <a class="button ghost" href="#dashboard">Return to Dashboard</a></div>
    </form>`;
}

function pending() {
  return `<span class="chip caution">${icon("clock")} Pending outcome example</span>
    <h2 id="story-title">Waiting for confirmation</h2>
    <p>The decision stays in progress until its result is confirmed by Contracts.</p>
    <div class="story-record">
      <dl><div><dt>Reviewed choice</dt><dd>Prioritize the clinic shipment</dd></div>
      <div><dt>Decision result</dt><dd>Confirmation pending</dd></div></dl>
    </div>
    <p>Returning to the Dashboard keeps the pending decision reachable from Contracts.</p>
    <div class="story-actions"><a class="button ghost" href="#dashboard">Return to Dashboard</a></div>`;
}

function outcome() {
  return `<span class="chip success">${icon("check")} Confirmed outcome example</span>
    <h2 id="story-title">The clinic shipment was prioritized</h2>
    <p>The dispatch coordinator records the request and asks you to explain the choice to the waiting businesses.</p>
    <div class="story-record">
      <dl><div><dt>Recorded choice</dt><dd>Prioritize the clinic shipment</dd></div>
      <div><dt>Reasoning review</dt><dd>Awaiting teacher review</dd></div>
      <div><dt>Economic effect</dt><dd>Payment or inventory effect · None recorded</dd></div></dl>
    </div>
    <div class="story-record"><h3>Chronicle <small class="proposed">· Proposed history read</small></h3>
      <p class="muted">A dated, read-only record of this choice and its confirmed outcome.</p></div>
    <div class="story-actions"><a class="button ghost" href="#dashboard">Return to Dashboard</a></div>`;
}

function contracts() {
  const views = [["choice", "Decision"], ["pending", "Pending"], ["outcome", "Outcome"]];
  let content;
  switch (storyState) {
    case "pending": content = pending(); break;
    case "outcome": content = outcome(); break;
    default: content = choice();
  }
  return `<div class="story-page">
    ${heading("A difficult delivery", "Contracts · Chapter 1 · Northreach", `<div class="segmented" role="group" aria-label="Story reference state">${views.map(
      ([value, title]) => `<button type="button" data-story-state="${value}" aria-pressed="${storyState === value}">${title}</button>`,
    ).join("")}</div>`)}
    <article class="panel story-card" aria-labelledby="story-title">
      ${storyScene()}
      <section class="panel-pad story-detail">${content}</section>
    </article>
  </div>`;
}

function routeFromLocation() {
  const hash = location.hash.slice(1);
  return nav.some(([value]) => value === hash) ? hash : "dashboard";
}

function currentTradeDraft() {
  return tradeDrafts.get(activeTicker) || { side: "buy", quantity: "" };
}

function restoreTradeForm() {
  const form = main.querySelector("[data-trade]");
  const draft = currentTradeDraft();
  form.elements.side.value = draft.side;
  form.elements.quantity.value = draft.quantity;
}

function render({ focus = false } = {}) {
  route = routeFromLocation();
  for (const menu of document.querySelectorAll(".navigation")) {
    menu.innerHTML = nav.map(([value, title, symbol]) => `<a href="#${value}"${value === route ? ' aria-current="page"' : ""}>${icon(symbol)}<span>${title}</span></a>`).join("");
  }
  switch (route) {
    case "market":
      main.innerHTML = market();
      main.querySelector("[data-search]").value = filter;
      main.querySelector("[data-industry]").value = industry;
      restoreTradeForm();
      break;
    case "contracts":
      main.innerHTML = contracts();
      if (storyState === "choice") main.querySelector("#rationale").value = storyDraft.rationale;
      break;
    default:
      main.innerHTML = dashboard();
  }
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function showReview(kind, values) {
  const text = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
  const details = dialog.querySelector(".dialog-body");
  dialog.querySelector("#review-title").textContent = kind === "trade" ? "Review order" : "Review your decision";
  const statements = kind === "trade"
    ? [`${values.side === "buy" ? "Buy" : "Sell"} ${values.quantity} shares · ${selectedAsset().ticker}`,
      `Last loaded price ${selectedAsset().currency} ${price(selectedAsset().price)}`,
      "A server quote and available funding account are required to confirm an order."]
    : [storyOptions.find(({ id }) => id === values.option).title, values.rationale,
      "Decision review from the synthetic reference."];
  details.replaceChildren(...statements.map((statement) => text("p", statement)));
  dialog.querySelector('button[type="button"]').textContent = kind === "trade" ? "Order unavailable" : "Commit unavailable";
  dialog.showModal();
}

main.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { ticker, range: newRange, storyState: newStory, findAsset } = button.dataset;
  if (ticker) {
    activeTicker = ticker;
    main.querySelector("[data-asset-chart]").innerHTML = chartSection(selectedAsset());
    main.querySelector("[data-related]").innerHTML = relatedContent(selectedAsset());
    restoreTradeForm();
    for (const row of main.querySelectorAll(".asset-row")) {
      row.setAttribute("aria-pressed", String(row.dataset.ticker === activeTicker));
    }
    if (matchMedia("(max-width: 635px)").matches) {
      const title = main.querySelector("#asset-title");
      title.tabIndex = -1;
      title.focus();
    }
  }
  if (newRange) {
    range = newRange;
    main.querySelector("[data-chart]").innerHTML = chart(selectedAsset());
    for (const control of main.querySelectorAll("[data-range]")) {
      control.setAttribute("aria-pressed", String(control.dataset.range === range));
    }
  }
  if (newStory === "choice" || newStory === "pending" || newStory === "outcome") {
    storyState = newStory;
    render();
    main.querySelector(`[data-story-state="${storyState}"]`).focus({ preventScroll: true });
  }
  if (findAsset !== undefined) main.querySelector("[data-search]").focus();
});

main.addEventListener("input", (event) => {
  const control = event.target;
  if (control.matches("[data-search]")) {
    filter = control.value;
    main.querySelector("[data-listings]").innerHTML = listingRows();
  }
  if (control.matches("[data-industry]")) {
    industry = control.value;
    main.querySelector("[data-listings]").innerHTML = listingRows();
  }
  if (control.closest("[data-trade]")) {
    tradeDrafts.set(activeTicker, { ...currentTradeDraft(), [control.name]: control.value });
  }
  if (control.closest("[data-story-form]")) {
    const key = control.name === "response" ? "option" : "rationale";
    storyDraft = { ...storyDraft, [key]: control.value };
  }
});

main.addEventListener("submit", (event) => {
  const form = event.target;
  event.preventDefault();
  if (form.matches("[data-trade]")) showReview("trade", currentTradeDraft());
  if (form.matches("[data-story-form]")) showReview("story", storyDraft);
});

main.addEventListener("error", (event) => {
  if (!event.target.matches?.("[data-fallback-media]")) return;
  event.target.hidden = true;
  event.target.nextElementSibling.hidden = false;
}, true);

window.addEventListener("hashchange", () => {
  if (route !== routeFromLocation() && location.hash !== "#main") render({ focus: true });
});
render();
