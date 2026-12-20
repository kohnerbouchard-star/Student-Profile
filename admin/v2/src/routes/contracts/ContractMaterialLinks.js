import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const MAX_LINKS = 10;

export function contractWebLink(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return "";
  try {
    const url = new URL(value);
    return !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function contractMaterialLink(value) {
  if (value?.type !== "link" || typeof value.url !== "string" || value.url.length > 2_000) return null;
  const url = contractWebLink(value.url);
  if (!url) return null;
  return {
    type: "link",
    title: typeof value.title === "string" ? value.title.trim().slice(0, 160) : "",
    url,
  };
}

export function ContractMaterialLinks(initialLinks = []) {
  const rows = [];
  const list = createElement("div", { className: "admin-contract-form__items" });
  const add = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    text: "Add reference link",
  });
  const element = createElement("fieldset", {
    className: "admin-contract-form__group",
    children: [
      createElement("legend", { text: "Reference links" }),
      createElement("p", { text: "Link to material students can access." }),
      list,
      add,
    ],
  });

  function addLink(material = {}, focus = false) {
    const title = AdminField({ name: "materialTitle", label: "Link title (optional)", value: material.title });
    const url = AdminField({
      name: "materialUrl", label: "Web address", type: "url",
      placeholder: "https://", value: material.url,
    });
    const remove = createElement("button", {
      className: "admin-button admin-button--quiet",
      attrs: { type: "button" },
      text: "Remove reference link",
    });
    const item = createElement("fieldset", {
      className: "admin-contract-form__group",
      children: [createElement("legend", { text: "Reference" }), title.element, url.element, remove],
    });
    const row = { title, url };
    rows.push(row);
    list.append(item);
    add.disabled = rows.length >= MAX_LINKS;
    remove.addEventListener("click", () => {
      rows.splice(rows.indexOf(row), 1);
      item.remove();
      add.disabled = false;
      add.focus();
    });
    if (focus) title.focus();
  }

  for (const link of initialLinks) addLink(link);
  add.addEventListener("click", () => addLink({}, true));

  function read(addError) {
    return rows.map(({ title, url }) => {
      title.setError("");
      url.setError("");
      const label = title.getValue().trim();
      const address = url.getValue().trim();
      if (label.length > 160) addError(title, "Link title", "Use 160 characters or fewer.");
      const material = contractMaterialLink({ type: "link", title: label, url: address });
      if (!material) addError(url, "Web address", "Enter an HTTP or HTTPS address up to 2,000 characters.");
      return material;
    }).filter(Boolean);
  }

  return { element, read };
}
