// Parse the immutable Edge source without executing, linking or downloading modules.
import fs from "node:fs";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { posix as path } from "node:path";
import { createHash } from "node:crypto";

const sum = value => createHash("sha256").update(value).digest("hex");
function insist(value, reason) {
  if (!value) throw new Error(reason);
}
const root = "backend/supabase/functions/";
function localPath(from, specifier) {
  insist(/^\.\.?\/[A-Za-z0-9_./-]+$/.test(specifier), "unsupported relative module");
  const target = path.normalize(path.join(path.dirname(from), specifier));
  insist(target.startsWith(root) || target.startsWith("backend/src/"), "outside Edge source boundary");
  return target;
}

function graph(input) {
  const { modules, lock, configs, roots } = input;
  insist(lock.version === "5", "unsupported lock format");
  const parsed = new Map();
  function imports(file) {
    if (!parsed.has(file)) {
      const text = modules[file];
      insist(typeof text === "string", "missing file " + file);
      insist(/\.(ts|js|mjs)$/.test(file), "unsupported runtime input");
      // The pinned TS emitter normalizes trivia around dynamic import and removes
      // type-only expressions. The VM parser returns decoded static ESM specifiers.
      const js = stripTypeScriptTypes(text, { mode: "transform" });
      insist(!/\bimport\s*\(|\bimport\s*\.\s*meta|\brequire\s*\(|\beval\s*\(|\bDeno\s*\.\s*(?:readFile(?:Sync)?|readTextFile(?:Sync)?|open(?:Sync)?)\b/.test(js),
        "dynamic module or filesystem input in " + file);
      const mod = new vm.SourceTextModule(js);
      parsed.set(file, { hash: sum(text), specs: mod.dependencySpecifiers });
    }
    return parsed.get(file);
  }

  function locked(specifier) {
    if (specifier.startsWith("https://")) {
      const pin = lock.redirects?.[specifier] ?? specifier;
      return /^[a-f0-9]{64}$/.test(lock.remote?.[pin] ?? "");
    }
    const npm = /^npm:((?:@[a-z0-9._-]+\/)?[a-z0-9._-]+)@(\d+\.\d+\.\d+)(?:\/[a-zA-Z0-9._/-]+)?$/.exec(specifier);
    if (!npm) return false;
    const id = npm[1] + "@" + npm[2];
    return lock.specifiers?.["npm:" + id] === npm[2] &&
      /^sha512-[A-Za-z0-9+/]+=*$/.test(lock.npm?.[id]?.integrity ?? "");
  }

  const graphs = {};
  for (const slug of Object.keys(roots).sort()) {
    const start = root + slug + "/index.ts";
    const config = configs[root + slug + "/deno.json"] ? root + slug + "/deno.json" : root + "deno.json";
    const value = configs[config];
    insist(value && Object.keys(value).every(k => ["imports", "compilerOptions", "tasks"].includes(k)) &&
      Object.entries(value.compilerOptions ?? {}).every(([k, v]) =>
        ["strict", "noImplicitAny", "useUnknownInCatchVariables"].includes(k) && typeof v === "boolean"),
      "unsupported compiler configuration");
    const mappings = value.imports ?? {};
    const dependencies = new Map();
    const external = new Set();
    // External modules may transitively resolve an exact import-map entry to local bytes.
    const mapped = [];
    for (const [key, target] of Object.entries(mappings)) {
      insist(locked(key), "unlocked or unsupported import mapping");
      mapped.push(localPath(config, target));
    }
    const pending = [start];
    while (pending.length) {
      const file = pending.pop();
      if (dependencies.has(file)) continue;
      const mod = imports(file);
      dependencies.set(file, mod.hash);
      for (const specifier of mod.specs) {
        if (specifier.startsWith(".")) {
          pending.push(localPath(file, specifier));
        } else if (Object.hasOwn(mappings, specifier)) {
          pending.push(localPath(config, mappings[specifier]));
        } else {
          insist(locked(specifier), "unlocked or unsupported external module in " + file);
          if (external.size === 0) pending.push(...mapped);
          external.add(specifier);
        }
      }
    }
    const body = [roots[slug], value.compilerOptions ?? {}, [...dependencies].sort(),
      [...external].sort(), external.size ? input.lockHash : null,
      external.size ? Object.entries(mappings).sort() : []];
    graphs[slug] = sum(JSON.stringify(body));
  }
  return graphs;
}

try {
  insist(process.versions.node === "22.23.1", "requires pinned Node 22.23.1");
  console.log(JSON.stringify(graph(JSON.parse(fs.readFileSync(0, "utf8")))));
} catch (e) {
  console.error("Edge graph refused:", String(e.message).slice(0, 180));
  process.exitCode = 1;
}
