import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderStatusPill } from "../components/ui.js";
import { formatPlayerZonedDateTime } from "../core/date-time.js";

const ATTENDANCE_LABELS = Object.freeze({ present: "Present", late: "Late", excused: "Excused", absent: "Absent" });

function renderAttendance(today) {
  if (!today) return "";
  if (today.state === "unavailable") return '<div class="player-terminal-profile-attendance"><dt>Attendance</dt><dd>Attendance unavailable</dd></div>';
  const status = today.state === "recorded" ? ATTENDANCE_LABELS[today.status] : "No attendance recorded for this class day";
  const instant = formatPlayerZonedDateTime(today.clockedInAt, today.timezone);
  let time = "";
  if (instant) time = `<br>Attendance recorded at <time datetime="${escapeHtml(today.clockedInAt)}">${escapeHtml(instant)}</time>`;
  else if (today.status === "present" || today.status === "late") time = "<br>Check-in time unavailable";
  const checkIn = today.recentCheckIn;
  const checkInTime = formatPlayerZonedDateTime(checkIn?.clockedInAt, today.timezone);
  const recentCheckIn = checkInTime ? `<div class="player-terminal-profile-attendance"><dt>Recent recorded check-in</dt><dd>Attendance date ${escapeHtml(checkIn.attendanceDate)}<br><time datetime="${escapeHtml(checkIn.clockedInAt)}">${escapeHtml(checkInTime)}</time></dd></div>` : "";
  return `<div class="player-terminal-profile-attendance"><dt>Attendance · ${escapeHtml(today.attendanceDate)}</dt><dd>${escapeHtml(status)}${time}</dd></div>${recentCheckIn}`;
}

function fact(label, value) {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Unavailable")}</dd></div>`;
}

function assignedCountry(session) {
  if (!session.countryName || session.countryName === "Unassigned") return "";
  return session.capital && session.capital !== "Not assigned"
    ? `${session.countryName} · ${session.capital}`
    : session.countryName;
}

export function renderProfilePage(data, config) {
  const { session } = data;
  const diagnostics = config.developerDiagnostics === true && config.environment === "development";
  const currency = session.currencyName && session.currencyName !== session.currencyCode
    ? `${session.currencyName} · ${session.currencyCode}`
    : session.currencyCode;
  const gameCode = session.gameCode && session.gameCode !== "—" ? fact("Game Code", session.gameCode) : "";
  const playerId = session.playerId === "—" ? "" : session.playerId;
  return `<section class="player-terminal-page player-terminal-profile-page" data-page="profile">
    <header class="player-terminal-page-heading">
      <div><h2>Your account</h2></div>
      ${config.usePreviewData ? renderStatusPill("Preview", "purple") : ""}
    </header>
    <div class="player-terminal-profile-layout">
      <section class="player-terminal-panel player-terminal-profile-identity" aria-label="Player details">
        <span class="player-terminal-profile-avatar" aria-hidden="true">${escapeHtml(session.initials)}</span>
        <div><h3>${escapeHtml(session.displayName)}</h3></div>
        <dl>
          ${fact("Player ID", playerId)}
          ${fact("Class", session.gameName)}
          ${gameCode}
          ${fact("Assigned country", assignedCountry(session))}
          ${fact("Currency", currency)}
          ${renderAttendance(session.attendanceToday)}
        </dl>
        <p class="player-terminal-profile-help">Ask your teacher to update your Player ID or reset your Access Code.</p>
      </section>
      <section class="player-terminal-panel player-terminal-session-actions" aria-labelledby="player-profile-session-title">
        <header><h3 id="player-profile-session-title">This device</h3><p>Sign out when you’re done on a shared device.</p></header>
        <button class="player-terminal-secondary-button" type="button" data-player-action="refresh-data">${icon("refresh")} Refresh account details</button>
        <button class="player-terminal-danger-button" type="button" data-player-action="logout">${icon("logout")} Sign out</button>
      </section>
      ${diagnostics ? `<section class="player-terminal-panel player-terminal-api-status">
        <header class="player-terminal-panel-header"><div><span>API ADAPTER</span><strong>Connection configuration</strong></div></header>
        <div class="player-terminal-api-lines"><span><small>BASE URL</small><code>${escapeHtml(config.apiBaseUrl)}</code></span><span><small>TRANSPORT</small><code>${config.usePreviewData ? "PreviewTransport" : "HttpTransport"}</code></span><span><small>WRITE SIMULATION</small><code>${String(config.simulatePreviewWrites)}</code></span><span><small>SESSION HEADER</small><code>x-econovaria-game-session-id</code></span></div>
        <p>Development diagnostics are enabled for this local session.</p>
      </section>` : ""}
    </div>
  </section>`;
}
