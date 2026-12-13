// Shared path snapshots from player-terminal/src/components/icons.js keep
// this file-open reference independent of an HTTP module loader.
const icons = {
  mark: '<path d="M3 19V8l9-5 9 5v11l-9 3-9-3Z"/><path d="M3 8l9 5 9-5M12 13v9M7 10l9-5"/>',
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.25"/><rect x="13.5" y="3.5" width="7" height="4.5" rx="1.25"/><rect x="13.5" y="10.5" width="7" height="10" rx="1.25"/><rect x="3.5" y="13" width="7" height="7.5" rx="1.25"/>',
  players: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-4 2.4-6 5.5-6s5 2 5.5 6"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 14c2.8-.1 4.5 1.6 5 5"/>',
  attendance: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3m13 5h3a2 2 0 0 0 2-2v-3M7 12l3 3 7-7"/>',
  contracts: '<path d="M8 4.25H5.75A1.75 1.75 0 0 0 4 6v14h16V6a1.75 1.75 0 0 0-1.75-1.75H16"/><path d="M9 3h6v4H9z"/><path d="m8 13 2 2 4.5-4.5M8 18h8"/>',
  loans: '<path d="M3 9 12 4l9 5H3Z"/><path d="M5 11v7m4-7v7m6-7v7m4-7v7M3 20h18"/><path d="M9.5 14h5M12 11.8v4.4"/>',
  arrow: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  cross: '<path d="m5.5 5.5 13 13M18.5 5.5l-13 13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.25 2"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/>',
};

const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
const tag = (label, className = "", symbol = "") => `<span class="tag ${className}">${symbol ? icon(symbol) : ""}${label}</span>`;
const button = (label, action, { primary = false, quiet = false, symbol = "", detailBack = false } = {}) =>
  `<button type="button" class="button${primary ? " primary" : ""}${quiet ? " quiet" : ""}${detailBack ? " detail-back" : ""}" data-action="${action}">${symbol ? icon(symbol) : ""}${label}</button>`;
const link = (label, href, { primary = false, symbol = "" } = {}) =>
  `<a class="button${primary ? " primary" : ""}" href="${href}">${symbol ? icon(symbol) : ""}${label}</a>`;
const facts = (entries) => `<dl class="facts">${entries.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
const heading = (title, copy, actions = "") =>
  `<header class="page-heading"><div><h1 id="page-title">${title}</h1><p class="muted">${copy}</p></div>${actions ? `<div class="controls">${actions}</div>` : ""}</header>`;

const players = [
  { name: "Min-ji Han · 한민지", id: "ECO-10B-007", country: "Northreach", presence: "Online", initials: "MH" },
  { name: "Alexandra Montgomery de la Cruz", id: "ECO-10B-012", country: "Yrethia", presence: "Online", initials: "AM" },
  { name: "서지우 · Jiwoo Seo", id: "ECO-10B-021", country: "Seoulis", presence: "Recent", initials: "JS" },
  { name: "Mara Rosales", id: "ECO-10B-022", country: "Northreach", presence: "Offline", initials: "MR" },
  { name: "Jun Park · 박준", id: "ECO-10B-023", country: "Yrethia", presence: "Online", initials: "JP" },
  ...["Gabriel Navarro", "Sofia Alves", "이하윤 · Ha-yoon Lee", "Ari Okafor", "김시우 · Si-woo Kim", "Isabella Santos",
    "Hana Ito", "Oscar Kim", "Mateo Rivera", "Samira Ali", "박현우 · Hyunwoo Park", "Jordan Nguyen",
    "Amelia Li", "Dae-Hyun Choi", "Noah Patel", "Chloe Martin", "Soo-min Jung", "Felix Rivera", "Min Seo",
    "Keiko Watanabe", "Yuna Kim", "Elena Cruz", "Alex Chen", "Maya Singh", "강도현 · Do-hyeon Kang", "Leah Wilson", "Ben Park"]
    .map((name, index) => ({
      name, id: `ECO-10B-${String(index + 30).padStart(3, "0")}`,
      country: ["Northreach", "Yrethia", "Seoulis"][index % 3], presence: ["Online", "Recent", "Offline"][index % 3],
      initials: `P${index + 6}`,
    })),
];

const submissions = [
  {
    player: players[1], time: "09:12", title: "Trade Corridor Risk Assessment and Cross-Border Supply Brief",
    requirements: "Compare two shipment routes, cite a change in the market or the news, and explain how the decision would affect the next delivery.",
    evidence: "The northern route reduced the expected cost. I chose the eastern route because the port bulletin forecasted a delay on the north line. The extra 12.50 NX₵ is less than the penalty for missing the delivery.",
  },
  {
    player: players[2], time: "09:07", title: "무역 협정과 공급망 위험 비교 보고서",
    requirements: "두 가지 운송 경로를 비교하고 시장 자료를 근거로 선택한 이유를 설명하세요.",
    evidence: "동부 항로가 운송비는 더 높지만, 북부 항로보다 예상 지연 시간이 짧았습니다. 납품 기한을 지키기 위해 동부 항로를 선택했습니다.",
  },
  {
    player: players[4], time: "08:54", title: "Trade Corridor Risk Assessment and Cross-Border Supply Brief",
    requirements: "Compare two shipment routes and explain the cost of missing the deadline.",
    evidence: "I used the same cargo size for each route. A lower posted price was outweighed by the delay risk, especially after the announcement about the port closure.",
  },
];

const main = document.querySelector("main");
const navigationDialog = document.querySelector("#navigation-dialog");
const operationDialog = document.querySelector("#operation-dialog");
const mobileMenu = document.querySelector("[data-open-navigation]");
const params = new URLSearchParams(location.search);
const routes = new Map([["overview", overview], ["players", roster], ["attendance", attendance], ["contracts", contracts], ["loans", loans]]);
const reviewResults = new Map();
const drafts = new Map();
let activeRoute = "overview";
let playerSelection = params.get("detail") === "player" ? 1 : null;
const contractDetails = new Map([["contract", 0], ["contract-ko", 1]]);
let submissionSelection = contractDetails.get(params.get("detail")) ?? null;
let search = "";
let presence = "all";
let scanReceipt = { player: players[0], time: "09:20:14" };
let selectedPlayerOpener = null;
let selectedSubmissionOpener = null;
let operationOpener = null;

function navigation() {
  const groups = [
    ["", [["overview", "Overview"]]],
    ["Operations", [["players", "Players"], ["attendance", "Attendance"]]],
    ["Finance", [["loans", "Loans"]]],
    ["Work", [["contracts", "Contracts"]]],
  ];
  return `<div class="brand"><span class="brand-mark">${icon("mark")}</span><div><strong>Econovaria</strong><small>Admin</small></div></div>
    <nav class="route-nav" aria-label="Primary">${groups.map(([group, entries]) => `<div class="nav-group">
      ${group ? `<p class="eyebrow">${group}</p>` : ""}
      ${entries.map(([id, title]) => `<a class="nav-link" href="#${id}"${activeRoute === id ? ' aria-current="page"' : ""}>${icon(id)}${title}</a>`).join("")}
    </div>`).join("")}</nav>`;
}

function renderNavigation() {
  document.querySelector(".rail").innerHTML = navigation();
  navigationDialog.innerHTML = `<div class="dialog-body">
    <button type="button" class="icon-button" data-close-navigation aria-label="Close navigation">${icon("cross")}</button>
    ${navigation()}
  </div>`;
  mobileMenu.innerHTML = icon("menu");
}

function overview() {
  const noticeUnavailable = params.get("state") === "unavailable";
  const focusList = `<ul class="action-list">
    <li><a class="action-row" href="#contracts" data-open-first-submission><span class="row-icon">${icon("contracts")}</span><span><strong>Trade Corridor Risk Assessment</strong><small>3 student submissions awaiting review</small></span>${icon("arrow")}</a></li>
    ${noticeUnavailable ? "" : `<li><a class="action-row" href="#loans"><span class="row-icon caution">${icon("loans")}</span><span><strong>Loan application needs review</strong><small>1 pending application · opens in Loans</small></span>${icon("arrow")}</a></li>`}
    <li><a class="action-row" href="#attendance"><span class="row-icon">${icon("attendance")}</span><span><strong>Continue attendance</strong><small>3 students not checked in</small></span>${icon("arrow")}</a></li>
  </ul>`;
  return `${heading("Overview", "Thursday, 10 December · Asia/Seoul")}
    <section class="card class-summary" aria-labelledby="class-title"><h2 id="class-title">Period 3</h2>
      <div class="controls">${tag("Active class", "ready", "check")}<span class="small"><strong>32</strong> students</span></div>
    </section>
    <div class="overview-grid">
      <section class="card" aria-labelledby="attention-title"><header class="card-head"><h2 id="attention-title">Needs attention</h2></header>
        ${noticeUnavailable ? '<p class="quiet-notice">Loan notices unavailable. <a href="#loans">Open Loans</a> to check the review queue.</p>' : ""}
        ${focusList}
      </section>
      <div class="overview-rail">
        <section class="card" aria-labelledby="attendance-today"><header class="card-head"><h2 id="attendance-today">Attendance today</h2><span class="small">Updated 09:20</span></header>
          ${attendanceSummary()}
          <p class="summary-note small">Latest scan · Min-ji Han · 한민지</p>
        </section>
        <section class="card" aria-labelledby="quick-actions"><h2 id="quick-actions">Quick actions</h2>
          <div class="controls">${link("Scan attendance", "#attendance", { primary: true, symbol: "attendance" })}${button("Add player", "create-player", { symbol: "plus" })}${button("Add contract", "create-contract", { symbol: "plus" })}</div>
        </section>
      </div>
    </div>`;
}

function attendanceSummary() {
  return `<div class="attendance-bar" role="img" aria-label="27 present, 2 late, 3 not checked in"><span style="flex:27"></span><span style="flex:2"></span><span style="flex:3"></span></div>
    <div class="triplet"><div><strong>27</strong><small>Present</small></div><div><strong>2</strong><small>Late</small></div><div><strong>3</strong><small>Not checked in</small></div></div>`;
}

function roster() {
  return `${heading("Players", "32 students in the selected class", button("Add player", "create-player", { primary: true, symbol: "plus" }))}
    <div class="split roster-split" data-has-detail="${playerSelection !== null}">
      <section class="card flush master-list" aria-labelledby="roster-label">
        <header><div class="card-head"><h2 id="roster-label">Class roster</h2><span id="player-count" class="small" role="status"></span></div>
          <div class="fields">
            <label class="filter grow">Search roster<input type="search" data-search placeholder="Name or Player ID" autocomplete="off"></label>
            <label class="filter">Presence<select data-presence><option value="all">All statuses</option><option>Online</option><option>Recent</option><option>Offline</option></select></label>
          </div>
        </header>
        <div class="table-region" tabindex="0" aria-label="Roster table"><table>
          <thead><tr><th scope="col">Player</th><th scope="col" class="compact-hide">Country</th><th scope="col">Presence</th></tr></thead>
          <tbody data-players></tbody>
        </table></div>
      </section>
      <section class="card inspector" aria-label="Player detail" data-player-detail>${playerDetail()}</section>
    </div>`;
}

function playerDetail() {
  const player = players[playerSelection];
  if (!player) return '<h2>Player details</h2><p class="muted">Select a student from the roster to inspect their profile.</p>';
  const note = playerSelection === 1 ? "Uses the full name for submitted work. 수업 중에는 이름 전체를 사용합니다." : "No administrative note for this student.";
  return `${button("Back to roster", "back-roster", { quiet: true, symbol: "back", detailBack: true })}
    <div class="identity"><span class="avatar" aria-hidden="true">${player.initials}</span><div><h2 tabindex="-1" data-player-title>${player.name}</h2><code class="small">${player.id}</code></div></div>
    ${facts([["Roster status", tag("Active", "ready", "check")], ["Country assignment", player.country], ["Presence", player.presence], ["Roster", "Period 3 · Advanced Economics"]])}
    <div class="details-copy"><h3>Administrative note</h3><p>${note}</p></div>
    <div class="controls">${button("Edit admin metadata", "edit-player")}${button("Update credentials", "credentials")}</div>`;
}

function drawRosterRows() {
  const query = search.toLowerCase().trim();
  const rows = players.map((player, index) => ({ ...player, index })).filter((player) =>
    (presence === "all" || presence === player.presence) && `${player.name} ${player.id}`.toLowerCase().includes(query));
  main.querySelector("#player-count").textContent = `${rows.length} of 32`;
  main.querySelector("[data-players]").innerHTML = rows.length ? rows.map((player) => `<tr data-selected="${player.index === playerSelection}">
    <td class="name-cell"><button class="name-button" type="button" data-player="${player.index}" aria-pressed="${player.index === playerSelection}"><strong>${player.name}</strong><small>${player.id}</small></button></td>
    <td class="compact-hide">${player.country}</td><td>${tag(player.presence, player.presence === "Online" ? "present" : "")}</td></tr>`).join("") :
    '<tr><td colspan="3">No players match these filters.</td></tr>';
}

function attendance() {
  const locked = params.get("state") === "locked";
  return `${heading("Attendance", "10 December · Thursday · Asia/Seoul")}
    <div class="split scan-layout">
      <section class="card scan-card" aria-labelledby="scan-title">
        <header class="card-head"><h2 id="scan-title">Scan attendance</h2>${locked ? tag("Day locked", "warning", "lock") : tag("Ready to scan", "ready", "check")}</header>
        <p class="muted">${locked ? "This class is locked for attendance changes." : "Use the class scanner or enter a Player ID."}</p>
        <form class="scan-form" data-scan-form>
          <label for="scan-input">Player ID</label>
          <div><input id="scan-input" name="player" placeholder="ECO-10B-007" autocomplete="off" spellcheck="false" required ${locked ? "disabled" : ""}>
          <button class="button primary" type="submit" ${locked ? "disabled" : ""}>${icon("attendance")}Record scan</button></div>
        </form>
        <div data-scan-receipt aria-live="polite">${scanResult()}</div>
      </section>
      <div class="overview-rail">
        <section class="card" aria-labelledby="attendance-summary"><header class="card-head"><h2 id="attendance-summary">Class summary</h2><span class="small">32 students</span></header>
          ${attendanceSummary()}
        </section>
        <section class="card" aria-labelledby="correction-title"><h2 id="correction-title">Corrections</h2>
          <p class="muted">Choose a player before changing a record or reward.</p>
          <div class="controls">${locked ? tag("Changes unavailable", "warning", "lock") : button("Review a correction", "correction")}</div>
        </section>
      </div>
    </div>`;
}

function scanResult() {
  if (scanReceipt.error) return `<section class="receipt receipt-error"><strong class="invalid">Player ID not found</strong><p>${scanReceipt.error}</p></section>`;
  return `<section class="receipt" aria-label="Latest sample scan"><div class="card-head"><span class="eyebrow">Latest scan · ${scanReceipt.time} KST</span>${tag("Present", "present", "check")}</div>
    <h3>${scanReceipt.player.name}</h3><code class="small">${scanReceipt.player.id}</code>
    <p><strong class="teal">+24.00 NX₵</strong> <span class="small">sample checking reward</span></p></section>`;
}

function contracts() {
  return `${heading("Contracts", "Review student work for the selected class", button("Add contract", "create-contract", { primary: true, symbol: "plus" }))}
    <div class="split queue-layout" data-has-detail="${submissionSelection !== null}">
      <section class="card master-list" aria-labelledby="review-queue">
        <header class="card-head"><h2 id="review-queue">Submitted for review</h2>${tag(`${3 - reviewResults.size} pending`, "warning")}</header>
        <ul class="record-list">${submissions.map((submission, index) => `<li><button class="record" type="button" data-submission="${index}" aria-pressed="${index === submissionSelection}">
          <strong>${submission.player.name}</strong><span>${submission.title}</span><span class="small"><span>${reviewResults.get(index) || "Submitted"}</span><span>Today · ${submission.time}</span></span></button></li>`).join("")}</ul>
      </section>
      <section class="card inspector" aria-label="Submission details">${submissionDetail()}</section>
    </div>`;
}

function submissionDetail() {
  const submission = submissions[submissionSelection];
  if (!submission) return '<h2>Submission detail</h2><p class="muted">Select a submission to inspect the requirements and player evidence.</p>';
  const result = reviewResults.get(submissionSelection);
  return `${button("Back to queue", "back-submissions", { quiet: true, symbol: "back", detailBack: true })}
    <div class="card-head"><span class="eyebrow">Manual review</span>${tag(result || "Awaiting review", result ? "ready" : "warning", result ? "check" : "clock")}</div>
    <div class="details-copy"><h2 tabindex="-1" data-submission-title>${submission.title}</h2><p class="small">${submission.player.name} · <code>${submission.player.id}</code> · submitted ${submission.time} KST</p></div>
    <div class="details-copy"><h3>Contract requirements</h3><p>${submission.requirements}</p></div>
    <div class="evidence-copy"><h3>Submitted evidence</h3><p>${submission.evidence}</p></div>
    <div class="review">
      ${result ? `<p class="review-result" role="status">Sample review recorded · ${result}</p>` : `
        <label for="feedback">Feedback<textarea id="feedback" aria-describedby="feedback-help" placeholder="Explain what the student should retain or change."></textarea></label>
        <p id="feedback-help" class="small">Required for revision or rejection.</p>
        <div class="controls">${button("Review approval", "approve", { primary: true })}${button("Request revision", "revision")}${button("Reject", "reject")}</div>`}
    </div>`;
}

function loans() {
  return `${heading("Loans", "Application linked from Overview")}
    <section class="card">
      ${link("Back to Overview", "#overview", { symbol: "back" })}
      <div class="card-head"><h2>Loan application</h2>${tag("Pending review", "warning", "clock")}</div>
      <p>Mara Rosales · ECO-10B-022</p>
      ${facts([["Requested amount", "250.00 NX₵"], ["Term", "14 game days"], ["Submitted", "09:16 KST"]])}
      <p class="small">The proposed handoff opens the matching queue entry. Loan approval and decline remain in the existing Loans workflow.</p>
    </section>`;
}

function draw({ focus = false } = {}) {
  const route = location.hash.slice(1);
  activeRoute = routes.has(route) ? route : "overview";
  main.innerHTML = `<div class="workspace" aria-labelledby="page-title">${routes.get(activeRoute)()}</div>`;
  if (activeRoute === "players") {
    main.querySelector("[data-search]").value = search;
    main.querySelector("[data-presence]").value = presence;
    drawRosterRows();
  }
  const draft = main.querySelector("#feedback");
  if (draft) draft.value = drafts.get(submissionSelection) || "";
  renderNavigation();
  if (focus) main.focus({ preventScroll: true });
}

function openOperation(title, context, { confirm = null, target = "" } = {}) {
  operationOpener = document.activeElement;
  operationDialog.innerHTML = `<div class="dialog-body">
    <div class="dialog-title"><h2 id="dialog-title">${title}</h2><button type="button" class="icon-button" data-action="dismiss-dialog" aria-label="Close review">${icon("cross")}</button></div>
    <p class="small">Advanced Economics · 국제경제 탐구 2학년</p>
    <p>${context}</p>
    <div class="controls">${button(confirm ? "Cancel" : "Close", "dismiss-dialog")}${confirm ? button(confirm, target, { primary: true }) : ""}</div>
  </div>`;
  operationDialog.showModal();
}

function review(action) {
  const feedback = main.querySelector("#feedback");
  if (action !== "approve" && !feedback.value.trim()) {
    feedback.setCustomValidity("Enter feedback before requesting revision or rejecting.");
    feedback.reportValidity();
    feedback.focus();
    return;
  }
  const titles = { approve: "Review approval", revision: "Review revision request", reject: "Review rejection" };
  const outcomes = { approve: "Approved", revision: "Revision requested", reject: "Rejected" };
  openOperation(titles[action], `Review the sample submission by ${submissions[submissionSelection].player.name}. This reference records a local preview of the outcome.`, {
    confirm: "Record sample outcome",
    target: `record-${action}`,
  });
  operationDialog.addEventListener("click", (event) => {
    if (event.target.closest("button")?.dataset.action !== `record-${action}`) return;
    reviewResults.set(submissionSelection, outcomes[action]);
    operationDialog.close();
    draw();
    main.querySelector("[data-submission-title]").focus();
  }, { signal: makeReviewLifetime() });
}

function makeReviewLifetime() {
  const controller = new AbortController();
  operationDialog.addEventListener("close", () => controller.abort(), { once: true });
  return controller.signal;
}

const actionDemos = {
  "create-player": ["Add player", "The existing Players form owns class-scoped creation. This reference shows the entry and review context."],
  "create-contract": ["Add contract", "The existing Contracts authoring form supports drafts, schedules, and publication. This reference shows the scoped entry."],
  "edit-player": ["Edit admin metadata", "The existing scoped form supports display name, status, country assignment, and an administrative note."],
  credentials: ["Update credentials", "The existing scoped credential form accepts a changed identifier or access code. Existing credentials are not displayed."],
  correction: ["Review a correction", "The existing Attendance form requires a selected student and date. It offers status correction, note editing, and reward adjustment."],
};

mobileMenu.addEventListener("click", () => navigationDialog.showModal());
document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});
navigationDialog.addEventListener("click", (event) => {
  if (event.target.closest("[data-close-navigation], a")) navigationDialog.close();
});
navigationDialog.addEventListener("close", () => {
  if (mobileMenu.getClientRects().length) mobileMenu.focus({ preventScroll: true });
});
operationDialog.addEventListener("close", () => {
  if (operationOpener?.isConnected) operationOpener.focus({ preventScroll: true });
});

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-open-first-submission]")) submissionSelection = 0;
  const rosterButton = event.target.closest("[data-player]");
  if (rosterButton) {
    selectedPlayerOpener = Number(rosterButton.dataset.player);
    playerSelection = selectedPlayerOpener;
    main.querySelector(".roster-split").dataset.hasDetail = "true";
    drawRosterRows();
    main.querySelector("[data-player-detail]").innerHTML = playerDetail();
    main.querySelector("[data-player-title]").focus();
  }
  const submissionButton = event.target.closest("[data-submission]");
  if (submissionButton) {
    selectedSubmissionOpener = Number(submissionButton.dataset.submission);
    submissionSelection = selectedSubmissionOpener;
    draw();
    main.querySelector("[data-submission-title]").focus();
  }
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "dismiss-dialog") operationDialog.close();
  if (action === "back-roster") {
    playerSelection = null;
    draw();
    (main.querySelector(`[data-player="${selectedPlayerOpener}"]`) || main.querySelector("[data-search]")).focus();
  }
  if (action === "back-submissions") {
    submissionSelection = null;
    draw();
    (main.querySelector(`[data-submission="${selectedSubmissionOpener}"]`) || main.querySelector("[data-submission]")).focus();
  }
  if (["approve", "revision", "reject"].includes(action)) review(action);
  if (Object.hasOwn(actionDemos, action)) openOperation(...actionDemos[action]);
});

main.addEventListener("input", (event) => {
  if (event.target.matches("[data-search]")) {
    search = event.target.value;
    drawRosterRows();
  }
  if (event.target.matches("#feedback")) {
    event.target.setCustomValidity("");
    drafts.set(submissionSelection, event.target.value);
  }
});

main.addEventListener("change", (event) => {
  if (event.target.matches("[data-presence]")) {
    presence = event.target.value;
    drawRosterRows();
  }
});

main.addEventListener("submit", (event) => {
  if (!event.target.matches("[data-scan-form]")) return;
  event.preventDefault();
  const input = event.target.querySelector("input");
  const player = players.find((item) => item.id === input.value.trim().toUpperCase());
  scanReceipt = player ? { player, time: "09:24:51" } : { error: "Check the class and Player ID, then try the scan again." };
  main.querySelector("[data-scan-receipt]").innerHTML = scanResult();
  input.value = "";
  input.focus();
});

window.addEventListener("hashchange", () => draw({ focus: true }));
draw();
