import { AdminDataTable, AdminEmptyState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { formatAdminDateTime } from "../../core/date-time.js";
import { checkpointReview } from "./WorldCheckpointReview.js";
import { WORLD_ARRIVAL_CLASS_IDS } from "./WorldManagementApi.js";
import { safeText } from "./WorldReadValues.js";
import { actionButton, displayNumber, displayTime, factGrid, sectionCard, statusPill, titleCase } from "./WorldViewHelpers.js";

export function campaignSection(model, { mutationsDisabled, onReviewedAction, selectedClassName, canManageWorld }) {
  const currentUnavailable = model.panels?.campaign?.status === "failed";
  const historyUnavailable = model.panels?.history?.status === "failed";
  const campaign = currentUnavailable ? null : model.campaign.current;
  const checkpoint = campaign?.scheduledAt ? formatAdminDateTime(campaign.scheduledAt, { timeZone: "UTC", includeTimeZone: true }) : "";
  const actions = [];
  if (campaign && ["active", "paused"].includes(campaign.status)) {
    const target = { campaignId: campaign.campaignId, revision: campaign.revision };
    const scope = `${safeText(selectedClassName, 240) || "Selected class"} · ${titleCase(campaign.currentPhase)}`;
    const pauseEffects = "New campaign checkpoints will stop. Effects already queued can still run.";
    if (campaign.status === "active") {
      actions.push(actionButton({
        label: "Pause",
        quiet: true,
        disabled: mutationsDisabled || !campaign.campaignId,
        action: "campaign-pause",
        onClick(event) {
          onReviewedAction({
            opener: event.currentTarget,
            title: "Pause this class’s campaign?",
            message: checkpoint ? `${pauseEffects} The next checkpoint keeps its scheduled time.` : pauseEffects,
            detail: scope,
            confirmLabel: "Pause campaign",
            action: () => onReviewedAction.handlers.onCampaignAction("pause", target),
          });
        },
      }));
    }
    if (campaign.status === "paused") {
      if (!campaign.scheduledAt && canManageWorld) {
        actions.push(actionButton({
          label: "Set checkpoint time",
          quiet: true,
          disabled: mutationsDisabled || !campaign.campaignId,
          action: "campaign-set-checkpoint",
          onClick(event) {
            onReviewedAction(checkpointReview({
              opener: event.currentTarget,
              scope,
              apply: (terms) => onReviewedAction.handlers.onCampaignAction("set_checkpoint", target, terms),
            }));
          },
        }));
      }
      actions.push(actionButton({
        label: "Resume",
        quiet: true,
        disabled: mutationsDisabled || !campaign.campaignId,
        action: "campaign-resume",
        onClick(event) {
          onReviewedAction({
            opener: event.currentTarget,
            title: "Resume this class’s campaign?",
            message: checkpoint
              ? "The campaign will become active. Its saved checkpoint can run when due, including on the next scheduler check if its time has passed."
              : "This paused campaign has no saved checkpoint time. Resuming makes it active. Automatic scheduling needs a recorded time.",
            detail: scope,
            confirmLabel: "Resume campaign",
            action: () => onReviewedAction.handlers.onCampaignAction("resume", target),
          });
        },
      }));
    }
    actions.push(actionButton({
      label: "Emergency disable",
      danger: true,
      disabled: mutationsDisabled || !campaign.campaignId,
      action: "campaign-emergency-disable",
      onClick(event) {
        onReviewedAction({
          opener: event.currentTarget,
          title: "Disable this class’s campaign?",
          message: `${pauseEffects} Disabling removes the Resume option.`,
          detail: scope,
          confirmLabel: "Disable campaign",
          tone: "danger",
          action: () => onReviewedAction.handlers.onCampaignAction("emergency_disable", target),
        });
      },
    }));
  }

  const historyTable = AdminDataTable({
    caption: "World campaign history",
    rows: historyUnavailable ? [] : model.campaign.history,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "eventKey",
        label: "Event",
        rowHeader: true,
        render: (value, row) => titleCase(value || row.toPhase, "World transition"),
      },
      {
        key: "fromPhase",
        label: "Transition",
        render: (_value, row) => `${titleCase(row.fromPhase)} → ${titleCase(row.toPhase)}`,
      },
      { key: "sequence", label: "Sequence", align: "end", render: displayNumber },
      {
        key: "reason",
        label: "Reason",
        render: (value) => value || "No reason recorded",
      },
      {
        key: "occurredAt",
        label: "Occurred",
        render: (value, row) => displayTime(value || row.createdAt),
      },
    ],
    emptyState: AdminEmptyState({
      title: historyUnavailable ? "Campaign history unavailable" : "No campaign history",
      message: historyUnavailable ? "Refresh World Management to try loading the event history again."
        : "No campaign events have been recorded.",
      compact: true,
    }),
  });

  return sectionCard({
    id: "world-campaign",
    eyebrow: "Simulation lifecycle",
    title: currentUnavailable ? "Current campaign unavailable"
      : campaign ? `${titleCase(campaign.currentPhase)} · ${titleCase(campaign.status)}`
      : model.campaign.history.length ? "No current campaign" : "No campaign initialized",
    description: currentUnavailable
      ? "Refresh World Management to check the current campaign and its schedule."
      : undefined,
    actions,
    children: [
      currentUnavailable ? null : factGrid([
        ["Campaign revision", campaign ? displayNumber(campaign.revision) : "—"],
        [campaign?.status === "paused" ? "Paused checkpoint" : "Next checkpoint", checkpoint
          || (campaign?.status === "paused" ? "No checkpoint time recorded" : "No time set")],
        ["Scheduler due", displayNumber(model.campaign.scheduler.due)],
        ["Active campaigns", displayNumber(model.campaign.scheduler.active)],
        ["Paused campaigns", displayNumber(model.campaign.scheduler.paused)],
        ["Emergency disabled", displayNumber(model.campaign.scheduler.emergencyDisabled)],
      ]),
      createElement("div", {
        className: "admin-world-route__table admin-world-route__table--history",
        children: historyTable.element,
      }),
    ],
  });
}

export function effectsSection(model, { mutationsDisabled, onReviewedAction }) {
  const table = AdminDataTable({
    caption: "Durable World effects",
    rows: model.effects,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "effectKind",
        label: "Effect",
        rowHeader: true,
        render: (value) => titleCase(value),
      },
      { key: "status", label: "State", render: statusPill },
      { key: "attemptCount", label: "Attempts", align: "end", render: displayNumber },
      {
        key: "lastErrorCode",
        label: "Last error",
        render: (value) => value ? titleCase(value) : "—",
      },
      {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (_value, effect) => {
          if (effect.status !== "failed") return "No action required";
          if (effect.recoveryAvailable === false) return effect.recoveryUnavailableReason || "Recovery unavailable";
          return actionButton({
            label: "Recover",
            quiet: true,
            disabled: mutationsDisabled || !effect.effectId,
            action: "effect-recover",
            onClick(event) {
              onReviewedAction({
                opener: event.currentTarget,
                title: "Recover failed World effect",
                message: `Retry the failed ${titleCase(effect.effectKind)} effect?`,
                detail: "Recovery uses the existing bounded, idempotent World effect-recovery contract.",
                action: () => onReviewedAction.handlers.onRecoverEffect(effect),
              });
            },
          });
        },
      },
    ],
    emptyState: AdminEmptyState({
      title: "No World effects",
      message: "No durable effect commands were returned for the selected game.",
      compact: true,
    }),
  });

  return sectionCard({
    id: "world-effects",
    eyebrow: "Simulation effects",
    title: `${displayNumber(model.effects.length)} effect commands`,
    description: `${displayNumber(model.summary.failedEffectCount)} failed effects require review. Effect payloads and News content are not displayed here.`,
    children: [createElement("div", {
      className: "admin-world-route__table admin-world-route__table--effects",
      children: table.element,
    })],
  });
}

export function arrivalsSection(model, { mutationsDisabled, onReviewedAction }) {
  const table = AdminDataTable({
    caption: "Arrival Class assignments",
    rows: model.arrivals,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "countryId",
        label: "Country",
        rowHeader: true,
        render: (value) => titleCase(value),
      },
      {
        key: "classId",
        label: "Arrival Class",
        render: (value, assignment) => {
          const select = createElement("select", {
            className: "admin-world-route__select",
            attrs: {
              "aria-label": `Arrival Class for ${titleCase(assignment.countryId)}`,
              disabled: mutationsDisabled || !assignment.assignmentId,
            },
          });
          WORLD_ARRIVAL_CLASS_IDS.forEach((classId) => {
            const option = createElement("option", {
              attrs: { value: classId },
              text: titleCase(classId),
            });
            option.selected = classId === assignment.classId;
            select.append(option);
          });
          return select;
        },
      },
      { key: "source", label: "Source", render: (value) => titleCase(value) },
      { key: "revision", label: "Revision", align: "end", render: displayNumber },
      {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (_value, assignment, rowIndex) => actionButton({
          label: "Correct",
          quiet: true,
          disabled: mutationsDisabled || !assignment.assignmentId,
          action: "arrival-correct",
          onClick(event) {
            const row = event.currentTarget.closest("tr");
            const select = row?.querySelector("select");
            const nextClass = String(select?.value || "").trim();
            if (!nextClass || nextClass === assignment.classId) return;
            onReviewedAction({
              opener: event.currentTarget,
              title: "Correct Arrival Class",
              message: `Change ${titleCase(assignment.countryId)} assignment from ${titleCase(assignment.classId)} to ${titleCase(nextClass)}?`,
              detail: `This revision-checked correction applies only to the authoritative assignment represented by row ${rowIndex + 1}.`,
              action: () => onReviewedAction.handlers.onCorrectArrival(assignment, nextClass),
            });
          },
        }),
      },
    ],
    emptyState: AdminEmptyState({
      title: "No Arrival Class assignments",
      message: "No initialized Arrival Class assignments were returned.",
      compact: true,
    }),
  });

  return sectionCard({
    eyebrow: "Arrival configuration",
    title: `${displayNumber(model.arrivals.length)} assignments`,
    description: "Corrections use only the eight Arrival Classes already accepted by the World Admin contract.",
    children: [createElement("div", {
      className: "admin-world-route__table admin-world-route__table--arrivals",
      children: table.element,
    })],
  });
}
