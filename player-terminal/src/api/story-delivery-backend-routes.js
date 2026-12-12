import { ApiRequestError, requireRouteText } from "./errors.js";

const LIST_PATH = "/players/me/story-deliveries";

function statePath(value, endpointKey) {
  const deliveryId = requireRouteText(value, "deliveryId", endpointKey).toLowerCase();
  if (/^ndl_[0-9a-f]{32}$/u.test(deliveryId)) return `${LIST_PATH}/${deliveryId}/state`;
  throw new ApiRequestError(`deliveryId is invalid for ${endpointKey}.`, {
    body: { code: "player_story_delivery_id_invalid", endpointKey },
  });
}

function storyDeliveryAction(value) {
  const action = requireRouteText(value, "action", "storyDeliveryState").toLowerCase();
  if (["seen", "dismissed", "acknowledged"].includes(action)) return action;
  throw new ApiRequestError("action is invalid for storyDeliveryState.", {
    body: { code: "player_story_delivery_action_invalid", endpointKey: "storyDeliveryState" },
  });
}

export const STORY_DELIVERY_ROUTE_BUILDERS = Object.freeze({
  storyDeliveries: () => ({ method: "GET", path: LIST_PATH }),
  storyDeliveryStatus: ({ params = {} }) => ({
    method: "GET",
    path: statePath(params.deliveryId, "storyDeliveryStatus"),
  }),
  storyDeliveryState: ({ params = {}, payload = {} }) => ({
    method: "POST",
    path: statePath(params.deliveryId || payload.deliveryId, "storyDeliveryState"),
    payload: { action: storyDeliveryAction(payload.action) },
  }),
});
