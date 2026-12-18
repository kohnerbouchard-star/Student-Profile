import { icon } from "../components/icons.js";
import { renderBusinessPage } from "./business-page.js";
import { renderBusinessWorkspaceSections } from "./business-workspace-sections.js";

export { renderBusinessProductionIntents } from "./business-production-controls.js";

export function renderBusinessWorkspacePage(data) {
  if (data?.business?.configured !== true) return renderBusinessPage(data);
  return `<section class="player-terminal-page player-terminal-business-page" data-page="business" data-business-workspace-v2><div class="player-terminal-page-heading"><div><h2>Business</h2><p>Manage stock, staff and production for your business.</p></div><div class="player-terminal-heading-actions"><button class="player-terminal-icon-button" type="button" data-player-action="refresh-data" aria-label="Refresh Business data">${icon("refresh")}</button></div></div>${renderBusinessWorkspaceSections(data)}</section>`;
}
