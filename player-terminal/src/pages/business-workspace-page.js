import { icon } from "../components/icons.js";
import { renderBusinessPage } from "./business-page.js";
import { renderBusinessWorkspaceSections } from "./business-workspace-sections.js";

export { renderBusinessProductionIntents } from "./business-production-controls.js";

export function renderBusinessWorkspacePage(data) {
  if (data?.business?.configured !== true) return renderBusinessPage(data);
  return `<section class="player-terminal-page player-terminal-business-page" data-page="business" data-business-workspace-v2><div class="player-terminal-page-heading"><div><small>PLAYER ENTERPRISE</small><h2>Business</h2><p>Operate from canonical Inventory, Banking, Store, Workforce, Equipment, manufacturing, governance, and receipt evidence.</p></div><div class="player-terminal-heading-actions"><button class="player-terminal-icon-button" type="button" data-player-action="refresh-data" aria-label="Refresh Business data">${icon("refresh")}</button></div></div>${renderBusinessWorkspaceSections(data)}</section>`;
}
