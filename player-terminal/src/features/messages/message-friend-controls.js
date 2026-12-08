// Keep the lookup and its response local to the Messages panel. Nothing is
// persisted in browser storage or broadcast through generic action events.
export function createMessageFriendControls({ mount, api }) {
  let controller = null;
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
        button.addEventListener("click", () => void load({ operation, recipientPlayerId: person.playerId, revision: person.revision }, scope));
        li.append(button);
      }
      return li;
    });
    list.replaceChildren(...rows);
    status.textContent = people.length ? (search ? "Matching classmates." : "Friends and pending requests.")
      : (search ? "No matching classmates are available." : "No friends or pending requests.");
    if (!search) {
      const select = mount.querySelector("[data-player-friend-recipient]");
      const create = mount.querySelector("[data-player-friend-create]");
      if (!select || !create) return;
      const previous = select.value;
      const friends = people.filter((person) => person.relationship === "friend");
      select.replaceChildren(new Option(friends.length ? "Choose a friend" : "No accepted friends", ""),
        ...friends.map((person) => new Option(person.name + " (" + person.playerId + ")", person.playerId)));
      if (friends.some((person) => person.playerId === previous)) select.value = previous;
      select.disabled = !data.canRequest || friends.length === 0;
      create.disabled = select.disabled;
    }
  }
  async function load(payload, scope) {
    controller?.abort();
    const attempt = new AbortController();
    controller = attempt;
    const status = scope.querySelector("[data-player-friend-status]");
    status.textContent = "Loading…";
    try {
      const response = await api.execute("messageFriends", payload, {}, { signal: attempt.signal });
      if (attempt.signal.aborted || !mount.contains(scope)) return;
      if (payload.operation === "search" || payload.operation === "list") render(scope, response.result, payload.operation === "search");
      else if (Array.isArray(response.result?.people)) render(scope, response.result, false);
      else if (response.result?.updated) {
        const select = mount.querySelector("[data-player-friend-recipient]");
        const create = mount.querySelector("[data-player-friend-create]");
        if (select) { select.value = ""; select.disabled = true; }
        if (create) create.disabled = true;
        scope.querySelector("[data-player-friend-list]").replaceChildren();
        status.textContent = "Friendship updated. Refresh friends to see the latest list.";
      } else throw new Error("Friendship response unavailable.");
    } catch (error) {
      if (attempt.signal.aborted || !mount.contains(scope)) return;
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
  return { destroy() {
    controller?.abort();
    mount.removeEventListener("submit", handleSubmit);
    mount.removeEventListener("click", handleClick);
  }};
}
