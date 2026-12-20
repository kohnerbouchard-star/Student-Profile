import { AdminDataTable, AdminEmptyState } from "../../components/index.js";
import { createElement } from "../../components/dom.js";
import { actionButton, displayBasisPoints, displayMinor, displayNumber, displayTime, sectionCard, statusPill, titleCase } from "./WorldViewHelpers.js";

export function geographySection(model, { mutationsDisabled, onReviewedAction, className }) {
  const unavailable = model.panels?.geography?.status === "failed";
  const locationNames = new Map(
    model.geography.locations.map((location) => [location.locationId, location.displayName]),
  );
  const locationsTable = AdminDataTable({
    caption: "World locations",
    rows: model.geography.locations,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "displayName",
        label: "Location",
        rowHeader: true,
      },
      { key: "countryId", label: "Country", render: (value) => titleCase(value) },
      { key: "locationKind", label: "Type", render: (value) => titleCase(value) },
      { key: "availability", label: "Availability", render: statusPill },
      { key: "revision", label: "Revision", align: "end", render: displayNumber },
    ],
    emptyState: AdminEmptyState({
      title: unavailable ? "Locations could not be loaded" : "No locations set up",
      message: unavailable ? "Refresh World Management to try again." : "This class has no World locations yet.",
      compact: true,
    }),
  });

  const routesTable = AdminDataTable({
    caption: "World routes",
    rows: model.geography.routes,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "fromLocationId",
        label: "Route",
        rowHeader: true,
        render: (_value, route) => {
          const from = locationNames.get(route.fromLocationId) || titleCase(route.fromLocationId);
          const to = locationNames.get(route.toLocationId) || titleCase(route.toLocationId);
          return `${from} → ${to}`;
        },
      },
      { key: "mode", label: "Mode", render: (value) => titleCase(value) },
      { key: "status", label: "State", render: statusPill },
      { key: "baseCostMinor", label: "Base cost (minor units)", align: "end", render: displayMinor },
      {
        key: "baseDurationMinutes",
        label: "Base duration",
        align: "end",
        render: (value) => Number.isFinite(Number(value)) ? `${displayNumber(value)} min` : "—",
      },
      {
        key: "costMultiplierBasisPoints",
        label: "Cost factor",
        align: "end",
        render: displayBasisPoints,
      },
      {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (_value, route) => {
          const reopening = route.status === "closed";
          return actionButton({
            label: reopening ? "Reopen" : "Close",
            quiet: true,
            danger: !reopening,
            disabled: mutationsDisabled || !model.runtime || !route.routeId,
            disabledReason: mutationsDisabled
              ? "Refresh World state before changing routes so the operation uses the latest revision."
              : !model.runtime
                ? "World runtime metadata is unavailable."
                : !route.routeId ? "This route has no actionable reference." : "",
            action: reopening ? "route-reopen" : "route-close",
            onClick(event) {
              const from = locationNames.get(route.fromLocationId) || titleCase(route.fromLocationId);
              const to = locationNames.get(route.toLocationId) || titleCase(route.toLocationId);
              onReviewedAction({
                opener: event.currentTarget,
                title: reopening ? "Reopen World route" : "Close World route",
                message: `${reopening ? "Reopen" : "Close"} ${from} → ${to} for ${className}?`,
                detail: reopening
                  ? "The route reopens with Recovery as the reason. The cost and duration factors return to 100%."
                  : "The route closes with War as the reason. The cost and duration factors return to 100%.",
                action: () => onReviewedAction.handlers.onToggleRoute(route),
              });
            },
          });
        },
      },
    ],
    emptyState: AdminEmptyState({
      title: unavailable ? "Travel routes could not be loaded" : "No routes set up",
      message: unavailable ? "Refresh World Management to try again." : "This class has no World routes yet.",
      compact: true,
    }),
  });

  return sectionCard({
    id: "world-geography",
    eyebrow: "Geography & movement",
    title: unavailable ? "Geography unavailable" : `${displayNumber(model.geography.locations.length)} locations · ${displayNumber(model.geography.routes.length)} routes`,
    children: [
      createElement("div", {
        className: "admin-world-route__table admin-world-route__table--locations",
        children: locationsTable.element,
      }),
      createElement("div", {
        className: "admin-world-route__table admin-world-route__table--routes",
        children: routesTable.element,
      }),
    ],
  });
}

export function travelSection(model) {
  const unavailable = model.panels?.travel?.status === "failed";
  const locationNames = new Map(
    model.geography.locations.map((location) => [location.locationId, location.displayName]),
  );
  const table = AdminDataTable({
    caption: "World travel journeys",
    rows: model.travel.journeys,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "fromLocationId",
        label: "Journey",
        rowHeader: true,
        render: (_value, journey) => {
          const from = locationNames.get(journey.fromLocationId) || titleCase(journey.fromLocationId);
          const to = locationNames.get(journey.toLocationId) || titleCase(journey.toLocationId);
          return `${from} → ${to}`;
        },
      },
      { key: "status", label: "State", render: statusPill },
      { key: "currencyCode", label: "Currency", render: (value) => value || "—" },
      {
        key: "totalCostMinor",
        label: "Cost (minor units)",
        align: "end",
        render: (value, journey) => {
          const cost = displayMinor(value);
          return journey.currencyCode && cost !== "—"
            ? `${cost} · ${journey.currencyCode}`
            : cost;
        },
      },
      {
        key: "totalDurationMinutes",
        label: "Duration",
        align: "end",
        render: (value) => Number.isFinite(Number(value)) ? `${displayNumber(value)} min` : "—",
      },
      {
        key: "arrivalAt",
        label: "Arrival",
        render: displayTime,
      },
    ],
    emptyState: AdminEmptyState({
      title: unavailable ? "Travel could not be loaded" : "No journeys recorded",
      message: unavailable ? "Refresh World Management to try again." : "Recorded journeys for this class will appear here.",
      compact: true,
    }),
  });

  return sectionCard({
    id: "world-travel",
    eyebrow: "Travel oversight",
    title: unavailable ? "Travel unavailable" : `${displayNumber(model.travel.states.length)} travel states · ${displayNumber(model.travel.journeys.length)} journeys`,
    children: [createElement("div", {
      className: "admin-world-route__table admin-world-route__table--travel",
      children: table.element,
    })],
  });
}

export function residencySection(model) {
  const unavailable = model.panels?.residency?.status === "failed";
  const table = AdminDataTable({
    caption: "World residency states",
    rows: model.residency,
    rowKey: (row) => row.rowKey,
    columns: [
      {
        key: "currentCountryId",
        label: "Current country",
        rowHeader: true,
        render: (value) => titleCase(value),
      },
      { key: "currencyCode", label: "Currency", render: (value) => value || "—" },
      {
        key: "pendingCountryId",
        label: "Pending move",
        render: (value) => value ? titleCase(value) : "None",
      },
      {
        key: "eligibleCountryIds",
        label: "Eligible countries",
        render: (value) => Array.isArray(value) && value.length
          ? value.map((item) => titleCase(item)).join(", ")
          : "—",
      },
      { key: "revision", label: "Revision", align: "end", render: displayNumber },
      { key: "updatedAt", label: "Updated", render: displayTime },
    ],
    emptyState: AdminEmptyState({
      title: unavailable ? "Residency could not be loaded" : "No residency records",
      message: unavailable ? "Refresh World Management to try again." : "Recorded residency for this class will appear here.",
      compact: true,
    }),
  });

  return sectionCard({
    eyebrow: "Residency oversight",
    title: unavailable ? "Residency unavailable" : `${displayNumber(model.residency.length)} residency records`,
    description: "You can view residency here, but you can’t change it.",
    children: [createElement("div", {
      className: "admin-world-route__table admin-world-route__table--residency",
      children: table.element,
    })],
  });
}
