// Keep the lookup and its response local to the Messages panel. Nothing is
// persisted in browser storage or broadcast through generic action events.
export function createMessageFriendControls({ mount, api, capture = () => null, current = () => true, onRelationshipChanged = () => {} }) {
  let controller = null;
  let retained = null;
  let recipients = null;
  let composeOpen = false;
  let canCompose = true;
  let canRequest = true;

  function reset() {
    controller?.abort();
    retained = null;
    recipients = null;
    composeOpen = false;
  }

  // Keep only Messages-owned local presentation through the shell's rerenders.
  // Leaving the route, disabling it, or rotating the session discards it.
  function beforeRender(allowed, composerAllowed = true, friendshipAllowed = true) {
    canCompose = composerAllowed;
    canRequest = friendshipAllowed;
    if (!allowed || (retained && !current(retained.ticket))) {
      reset();
      return;
    }
    const scope = mount.querySelector("[data-player-friends]");
    if (scope) retained = { scope, ticket: capture() };
    const select = mount.querySelector("[data-player-friend-recipient]");
    if (select) {
      composeOpen = select.closest("details")?.open === true;
      if (recipients) recipients.selected = select.value;
    }
  }

  function afterRender() {
    const replacement = mount.querySelector("[data-player-friends]")?.closest("details");
    const panel = retained?.scope.closest("details");
    if (replacement && panel && current(retained.ticket)) replacement.replaceWith(panel);
    const compose = mount.querySelector("[data-player-friend-recipient]")?.closest("details");
    if (compose) compose.open = composeOpen;
    updateRecipients();
    updateRequests();
  }

  function updateRequests() {
    mount.querySelectorAll("[data-player-friend-request]").forEach((button) => { button.disabled = !canRequest; });
  }

  function updateRecipients() {
    const select = mount.querySelector("[data-player-friend-recipient]");
    const create = mount.querySelector("[data-player-friend-create]");
    if (!select || !create || !recipients) return;
    const { friends, canRequest, selected } = recipients;
    select.replaceChildren(new Option(friends.length ? "Choose a friend" : "No accepted friends", ""),
      ...friends.map((person) => new Option(person.name + " (" + person.playerId + ")", person.playerId)));
    if (friends.some((person) => person.playerId === selected)) select.value = selected;
    select.disabled = !canCompose || !canRequest || friends.length === 0;
    create.disabled = select.disabled;
  }
  function render(scope, data, search) {
    const list = scope.querySelector("[data-player-friend-list]");
    const status = scope.querySelector("[data-player-friend-status]");
    const people = Array.isArray(data?.people) ? data.people : null;
    if (!people) throw new Error("Friend list unavailable.");
    const rows = people.map((person) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = person.name + " (" + person.playerId + ")";
      li.append(name);
      const relationship = person.relationship;
      if (relationship === "outgoing" || relationship === "friend") {
        const state = document.createElement("small");
        state.textContent = relationship === "outgoing" ? " Request sent" : " Friends";
        li.append(state);
      }
      const actions = relationship === "incoming"
        ? (data.canRequest ? [["accept", "Accept"], ["remove", "Decline"]] : [["remove", "Decline"]])
        : relationship === "outgoing" ? [["remove", "Cancel request"]]
        : relationship === "friend" ? [["remove", "Remove friend"]]
        : data.canRequest ? [["request", "Add friend"]] : [];
      for (const [operation, label] of actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "player-terminal-secondary-button";
        button.textContent = label;
        if (operation === "request" || operation === "accept") button.dataset.playerFriendRequest = "";
        button.addEventListener("click", () => { if (!button.disabled) void load({ operation, recipientPlayerId: person.playerId, revision: person.revision }, scope); });
        li.append(button);
      }
      return li;
    });
    list.replaceChildren(...rows);
    updateRequests();
    status.textContent = people.length ? (search ? "Matching classmates." : "Friends and pending requests.")
      : (search ? "No matching classmates are available." : "No friends or pending requests.");
    if (!search) {
      recipients = {
        friends: people.filter((person) => person.relationship === "friend"),
        canRequest: data.canRequest,
        selected: mount.querySelector("[data-player-friend-recipient]")?.value ?? recipients?.selected,
      };
      updateRecipients();
    }
  }
  async function load(payload, scope) {
    controller?.abort();
    const attempt = new AbortController();
    controller = attempt;
    const ticket = capture();
    const active = () => !attempt.signal.aborted && current(ticket)
      && (mount.contains(scope) || retained?.scope === scope);
    const status = scope.querySelector("[data-player-friend-status]");
    status.textContent = "Loading…";
    try {
      const response = await api.execute("messageFriends", payload, {}, { signal: attempt.signal });
      if (!active()) return;
      if (response.result?.updated === true && ["accept", "remove"].includes(payload.operation)) onRelationshipChanged();
      if (payload.operation === "search" || payload.operation === "list") render(scope, response.result, payload.operation === "search");
      else if (Array.isArray(response.result?.people)) render(scope, response.result, false);
      else if (response.result?.updated) {
        recipients = { friends: [], canRequest: false, selected: "" };
        updateRecipients();
        scope.querySelector("[data-player-friend-list]").replaceChildren();
        status.textContent = "Friendship updated. Refresh friends to see the latest list.";
      } else throw new Error("Friendship response unavailable.");
    } catch (error) {
      if (!active()) return;
      status.textContent = error?.status === 409
        ? "The friendship changed. Refresh the list before trying again."
        : "Friends could not be loaded or updated. Try refreshing.";
    }
  }
  function handleSubmit(event) {
    const form = event.target.closest("[data-player-friend-search]");
    const scope = form?.closest("[data-player-friends]");
    if (!scope) return;
    event.preventDefault();
    const prefix = form.elements.namedItem("prefix").value.trim();
    if (prefix.length < 2) {
      scope.querySelector("[data-player-friend-status]").textContent = "Enter at least two characters.";
      return;
    }
    void load({ operation: "search", prefix }, scope);
  }
  function handleClick(event) {
    const button = event.target.closest("[data-player-friends-load]");
    const scope = button && mount.querySelector("[data-player-friends]");
    if (!scope) return;
    scope.closest("details").open = true;
    void load({ operation: "list" }, scope);
  }
  mount.addEventListener("submit", handleSubmit);
  mount.addEventListener("click", handleClick);
  return { beforeRender, afterRender, retireRecipient(playerId) {
    if (!recipients) return;
    recipients.friends = recipients.friends.filter((person) => person.playerId !== playerId);
    if (recipients.selected === playerId) recipients.selected = "";
    updateRecipients();
  }, destroy() {
    reset();
    mount.removeEventListener("submit", handleSubmit);
    mount.removeEventListener("click", handleClick);
  }};
}
