import { isEndpointEnabled, isRouteEnabled } from "../api/capabilities.js";
import { escapeHtml, formatNumber } from "../core/format.js";
import { icon } from "../components/icons.js";
import { renderStatusPill } from "../components/ui.js";

const TABS = ["Overview", "Skills", "Achievements", "Licenses"];
const WORKSHOP_BENEFIT = "progression.production.basics";

function progressBar(label, value, min = 0, max = 100, width = value) {
  return `<div class="player-terminal-progress-track" role="progressbar" aria-label="${escapeHtml(label)}"
    aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${escapeHtml(value)}"><i style="width:${escapeHtml(width)}%"></i></div>`;
}

function renderLevel(progression) {
  const { level, xp, currentLevelXp, nextLevelXp, skillPoints, licenses, achievements } = progression;
  const maxLevel = level >= 20;
  const hasTarget = nextLevelXp > currentLevelXp;
  const percent = maxLevel ? 100 : hasTarget
    ? Math.max(0, Math.min(100, Math.round(100 * (xp - currentLevelXp) / (nextLevelXp - currentLevelXp)))) : null;
  const active = licenses.filter((license) => license.status === "Active" &&
    progression.skills.some((skill) => skill.capability === license.capability && skill.unlocked && skill.benefitAvailable === true)).length;
  return `<section class="player-terminal-progression-hero" aria-label="Level and rewards">
    <span class="player-terminal-level-orb" aria-label="Current level ${escapeHtml(level)}">${escapeHtml(level)}</span>
    <div><small>${escapeHtml(progression.title)}</small><h3>${escapeHtml(progression.playerName)}</h3><p>${escapeHtml(progression.summary)}</p>
      <div class="player-terminal-xp-row">
        <strong>${escapeHtml(formatNumber(xp))} XP</strong>
        <span>${maxLevel ? "Maximum level reached" : hasTarget ? `Next at ${escapeHtml(formatNumber(nextLevelXp))} XP` : "Next level target unavailable"}</span>
        ${percent === null ? "" : progressBar("Level progress", percent)}
      </div>
    </div>
    <dl>
      <div><dt>Skill points</dt><dd>${escapeHtml(skillPoints)}</dd></div>
      <div><dt>Active skills</dt><dd>${escapeHtml(active)}</dd></div>
      <div><dt>Achievements</dt><dd>${achievements.filter((item) => item.complete).length} / ${achievements.length}</dd></div>
      <div><dt>Rewards to claim</dt><dd>${achievements.filter((item) => item.claimable === true && item.rewardId).length}</dd></div>
    </dl>
  </section>`;
}

function renderSkill(skill, progression, capabilities) {
  const available = skill.benefitAvailable === true;
  const workshop = skill.capability === WORKSHOP_BENEFIT;
  const minimumLevel = Number(skill.minimumLevel) || 1;
  const prerequisite = progression.skills.find((item) => item.id === skill.prerequisiteSkillId);
  const missingPrerequisite = Boolean(skill.prerequisiteSkillId && !prerequisite?.unlocked);
  const blocked = minimumLevel > progression.level || missingPrerequisite || skill.cost > progression.skillPoints;
  const canUnlock = isEndpointEnabled(capabilities, "progressionUnlock");
  const status = skill.unlocked ? "Unlocked" : !available ? "Benefit unavailable" : blocked ? "Locked" : canUnlock ? "Ready to unlock" : "Unlock unavailable";
  const description = available ? workshop ? "Unlocks material-planning guidance in Crafting." : skill.description
    : skill.unlocked ? "Previously unlocked. Its benefit is unavailable." : "This skill’s benefit is unavailable.";
  return `<article class="${skill.unlocked ? "is-unlocked" : ""}" data-player-progression-record="${escapeHtml(skill.id)}">
    <span aria-hidden="true">${icon(skill.icon)}</span>
    <div>
      <small>${escapeHtml(skill.category)} · Tier ${escapeHtml(Number(skill.tier) || 1)}</small>
      <h3 tabindex="-1">${escapeHtml(skill.name)}</h3>
      <p>${escapeHtml(description)}</p>
      ${available && !skill.unlocked ? `<ul class="player-terminal-skill-requirements">
        <li>Required level ${escapeHtml(minimumLevel)}${minimumLevel > progression.level ? " (not reached)" : ""}</li>
        <li>${skill.prerequisiteSkillId ? `Requires ${escapeHtml(prerequisite?.name || "an earlier skill")}${missingPrerequisite ? " (locked)" : ""}` : "No prerequisite skill"}</li>
        <li>${escapeHtml(skill.cost)} skill ${skill.cost === 1 ? "point" : "points"}${skill.cost > progression.skillPoints ? " (not enough points)" : ""}</li>
      </ul>` : ""}
    </div>
    <div class="player-terminal-progression-actions">
      ${renderStatusPill(status, skill.unlocked ? available ? "green" : "amber" : blocked || !available || !canUnlock ? "amber" : "cyan")}
      ${available && !skill.unlocked && !blocked && canUnlock ? `<button class="player-terminal-compact-button" type="button" data-player-skill-unlock="${escapeHtml(skill.id)}">Unlock</button>` : ""}
      ${workshop && available && skill.unlocked && isRouteEnabled(capabilities, "crafting") ? '<a class="player-terminal-compact-button" href="#crafting" data-route="crafting">Open Crafting</a>' : ""}
    </div>
  </article>`;
}

function rewardLabel(item) {
  if (item.rewardKind === "badge") return "Badge";
  const amount = formatNumber(item.rewardAmount);
  if (item.rewardKind === "skill_points") return `${amount} skill ${item.rewardAmount === 1 ? "point" : "points"}`;
  if (item.rewardKind === "reputation") return `${amount} reputation ${item.rewardAmount === 1 ? "point" : "points"}`;
  return "";
}

function renderAchievement(item, canClaim) {
  const reward = item.rewardId ? rewardLabel(item) : "";
  const pending = Boolean(item.rewardId && item.claimable === true);
  const status = pending ? "Reward ready" : item.rewardId && item.claimable === false ? "Reward claimed" : item.complete ? "Complete" : "In progress";
  return `<article class="${item.complete ? "is-complete" : ""}" data-player-progression-record="${escapeHtml(item.id)}">
    <span aria-hidden="true">${icon(item.complete ? "trophy" : "lock")}</span>
    <div><h3 tabindex="-1">${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p><small>${escapeHtml(item.progressText)}</small></div>
    <div class="player-terminal-progression-actions">
      ${renderStatusPill(status, item.complete ? "green" : "cyan")}
      ${reward ? `<small>${escapeHtml(reward)}</small>` : ""}
      ${pending && canClaim ? `<button class="player-terminal-compact-button" type="button" data-player-reward-claim="${escapeHtml(item.rewardId)}">Claim reward</button>`
        : pending ? "<small>Claiming is unavailable in this game.</small>" : ""}
    </div>
  </article>`;
}

function renderLicense(item, progression) {
  const skill = progression.skills.find(({ capability }) => capability && capability === item.capability);
  const unavailable = skill?.benefitAvailable === false || item.status === "Benefit unavailable";
  return `<article>
    <span aria-hidden="true">${icon(item.icon)}</span>
    <div><small>${escapeHtml(item.issuer)}</small><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(unavailable ? "Previously unlocked. Its benefit is unavailable." : item.description)}</p></div>
    <div class="player-terminal-progression-actions">${renderStatusPill(unavailable ? "Benefit unavailable" : item.status, !unavailable && item.status === "Active" ? "green" : "amber")}</div>
  </article>`;
}

function renderOverview(progression) {
  const reputation = progression.reputation.map((item) => {
    const width = Math.max(0, Math.min(200, Number(item.displayScore ?? (Number(item.score) + 100)))) / 2;
    return `<article><div><span aria-hidden="true">${icon(item.icon)}</span><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.label)} · ${item.public ? "Public" : "Private"}</small></div></div>
      <div><strong>${escapeHtml(item.score > 0 ? `+${item.score}` : item.score)}</strong>${progressBar(`${item.name} reputation`, item.score, -100, 100, width)}</div></article>`;
  }).join("");
  const milestones = progression.milestones.map((item) => `<article>
    <span aria-hidden="true">${icon(item.icon)}</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.detail)}</small>${progressBar(`${item.title} progress`, item.progress)}</div><em>${escapeHtml(item.progress)}%</em>
  </article>`).join("");
  return `<div class="player-terminal-progression-grid">
    <section class="player-terminal-panel"><h3>Reputation</h3><div class="player-terminal-reputation-list">${reputation || "<p>No reputation recorded yet.</p>"}</div></section>
    <section class="player-terminal-panel"><h3>Milestones</h3><div class="player-terminal-milestone-list">${milestones || "<p>No milestones to show yet.</p>"}</div></section>
  </div>`;
}

export function renderProgressionPage(data, ui) {
  const { progression, capabilities } = data;
  const tab = TABS.includes(ui.progressionTab) ? ui.progressionTab : "Overview";
  let panel = "";
  switch (tab) {
    case "Skills":
      panel = `<section class="player-terminal-panel player-terminal-skills-panel"><h3>${escapeHtml(progression.skillPoints)} points available</h3>
        <div>${progression.skills.map((item) => renderSkill(item, progression, capabilities)).join("") || "<p>No skills to show yet.</p>"}</div></section>`;
      break;
    case "Achievements":
      panel = `<section class="player-terminal-panel player-terminal-achievements-panel"><h3>Achievements and rewards</h3>
        <div>${progression.achievements.map((item) => renderAchievement(item, isEndpointEnabled(capabilities, "progressionClaim"))).join("") || "<p>No achievements to show yet.</p>"}</div></section>`;
      break;
    case "Licenses":
      panel = `<section class="player-terminal-panel player-terminal-licenses-panel"><h3>Skill unlocks</h3>
        <div>${progression.licenses.map((item) => renderLicense(item, progression)).join("") || "<p>No skills unlocked yet.</p>"}</div></section>`;
      break;
    default: panel = renderOverview(progression);
  }
  return `<section class="player-terminal-page player-terminal-progression-page">
    <header class="player-terminal-page-heading"><div><h2>Progression</h2></div></header>
    ${renderLevel(progression)}
    <div class="player-terminal-progression-tabs" role="tablist" aria-label="Progression sections">
      ${TABS.map((item) => `<button id="player-progression-tab-${item}" class="${item === tab ? "active" : ""}" type="button" role="tab"
        tabindex="${item === tab ? "0" : "-1"}" aria-selected="${item === tab}" aria-controls="player-progression-panel" data-player-progression-tab="${item}">${item}</button>`).join("")}
    </div>
    <div id="player-progression-panel" role="tabpanel" aria-labelledby="player-progression-tab-${tab}" tabindex="0">${panel}</div>
  </section>`;
}
