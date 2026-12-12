import { escapeHtml } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderStatusPill } from "../components/ui.js";
import { formatPlayerZonedDateTime } from "../core/date-time.js";

const ATTENDANCE_LABELS = Object.freeze({ present: "Present", late: "Late", excused: "Excused", absent: "Absent" });

function renderAttendance(today) {
  if (!today) return "";
  if (today.state === "unavailable") return "<div><dt>Attendance</dt><dd>Attendance unavailable</dd></div>";
  const status = today.state === "recorded" ? ATTENDANCE_LABELS[today.status] : "No attendance recorded for this class day";
  const instant = formatPlayerZonedDateTime(today.clockedInAt, today.timezone);
  let time = "";
  if (instant) time = `<br>Attendance recorded at <time datetime="${escapeHtml(today.clockedInAt)}">${escapeHtml(instant)}</time>`;
  else if (today.status === "present" || today.status === "late") time = "<br>Check-in time unavailable";
  const checkIn = today.recentCheckIn;
  const checkInTime = formatPlayerZonedDateTime(checkIn?.clockedInAt, today.timezone);
  const recentCheckIn = checkInTime ? `<div><dt>Recent recorded check-in</dt><dd>Attendance date ${escapeHtml(checkIn.attendanceDate)}<br><time datetime="${escapeHtml(checkIn.clockedInAt)}">${escapeHtml(checkInTime)}</time></dd></div>` : "";
  return `<div><dt>Attendance · ${escapeHtml(today.attendanceDate)}</dt><dd>${escapeHtml(status)}${time}</dd></div>${recentCheckIn}`;
}

export function renderProfilePage(data, config) {
  const { session } = data;
  const diagnostics = config.developerDiagnostics === true && config.environment === "development";
  let country = session.countryName;
  if (!country || country === "Unassigned") {
    country = session.countryAssignment === null ? "No country assigned" : "Country assignment unavailable";
  } else if (session.capital && session.capital !== "Not assigned") {
    country = `${country} · ${session.capital}`;
  }
  const currency = session.currencyName === session.currencyCode
    ? session.currencyCode
    : `${session.currencyName} · ${session.currencyCode}`;
  const gameCode = session.gameCode && session.gameCode !== "—"
    ? `<div><dt>Game Code</dt><dd>${escapeHtml(session.gameCode)}</dd></div>`
    : "";
  return `<section class="player-terminal-page player-terminal-profile-page" data-page="profile">
    <header class="player-terminal-page-heading"><div><h2>Your account</h2></div>${config.usePreviewData ? renderStatusPill("PREVIEW", "purple") : ""}</header>
    <div class="player-terminal-profile-layout">
      <section class="player-terminal-panel player-terminal-profile-identity">
        <span class="player-terminal-profile-avatar">${escapeHtml(session.initials)}</span><div><small>${escapeHtml(session.playerId)}</small><h3>${escapeHtml(session.displayName)}</h3></div>
        <dl><div><dt>Game</dt><dd>${escapeHtml(session.gameName)}</dd></div>${gameCode}<div><dt>Assigned country</dt><dd>${escapeHtml(country)}</dd></div><div><dt>Currency</dt><dd>${escapeHtml(currency)}</dd></div>${renderAttendance(session.attendanceToday)}</dl>
      </section>
      ${diagnostics ? `<section class="player-terminal-panel player-terminal-api-status">
        <header class="player-terminal-panel-header"><div><span>API ADAPTER</span><strong>Connection configuration</strong></div></header>
        <div class="player-terminal-api-lines"><span><small>BASE URL</small><code>${escapeHtml(config.apiBaseUrl)}</code></span><span><small>TRANSPORT</small><code>${config.usePreviewData ? "PreviewTransport" : "HttpTransport"}</code></span><span><small>WRITE SIMULATION</small><code>${String(config.simulatePreviewWrites)}</code></span><span><small>SESSION HEADER</small><code>x-econovaria-game-session-id</code></span></div>
        <p>Development diagnostics are enabled for this local session.</p>
      </section>` : ""}
      <section class="player-terminal-panel player-terminal-session-actions">
        <header class="player-terminal-panel-header"><div><span>SESSION CONTROL</span><strong>Player terminal</strong></div></header>
        <button class="player-terminal-secondary-button" type="button" data-player-action="refresh-data">${icon("refresh")} Refresh this section</button>
        <button class="player-terminal-danger-button" type="button" data-player-action="logout">${icon("logout")} Sign out</button>
      </section>
    </div>
  </section>`;
}
