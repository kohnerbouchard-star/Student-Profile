import { spawnSync } from "node:child_process";

export function requireDisposableProvisioningDatabase(requested, statusEnv) {
  const parse = (value) => {
    let url;
    try { if (/^[\x21-\x7E]+$/u.test(value)) url = new URL(value); } catch {}
    if (!url || !["postgresql:", "postgres:"].includes(url.protocol) ||
        !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname.toLowerCase()) ||
        !/^\d{1,5}$/.test(url.port) || Number(url.port) < 1 || Number(url.port) > 65535 ||
        url.pathname !== "/postgres" || url.search || url.hash ||
        !url.username || !url.password || value.includes("?") || value.includes("#")) {
      throw new Error("Provisioning requires a verified local Supabase database URL.");
    }
    return url;
  };
  const desired = parse(requested);
  const rows = statusEnv.split(/\r?\n/u).filter((line) => /^\s*DB_URL\s*=/u.test(line));
  const match = rows.length === 1 ? rows[0].match(/^DB_URL="([^"\r\n]+)"$/u) : null;
  if (!match) throw new Error("Local Supabase database identity could not be verified.");
  const reported = parse(match[1]);
  const host = (url) => url.hostname.toLowerCase() === "localhost" ? "127.0.0.1" : url.hostname;
  if (host(desired) !== host(reported) || desired.port !== reported.port ||
      desired.username !== reported.username || desired.password !== reported.password) {
    throw new Error("Provisioning database does not match the active local Supabase project.");
  }
  reported.hostname = host(reported);
  return reported.href;
}

export function verifiedLocalProvisioningTarget({ requested, root, spawn = spawnSync, env = process.env }) {
  const result = spawn(
    "npx", ["--no-install", "supabase", "status", "--workdir", "backend", "-o", "env"],
    { cwd: root, encoding: "utf8", timeout: 15_000, maxBuffer: 256 * 1024, stdio: ["ignore", "pipe", "pipe"] },
  );
  if (result.status !== 0) throw new Error("Could not verify the active local Supabase project for provisioning.");
  return {
    url: requireDisposableProvisioningDatabase(requested, result.stdout),
    env: Object.fromEntries(Object.entries(env).filter(([key]) => !/^PG/i.test(key))),
  };
}
