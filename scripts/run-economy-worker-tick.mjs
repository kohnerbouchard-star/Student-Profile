#!/usr/bin/env node

import { randomUUID } from "node:crypto";
import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import scheduler from "../ops/worker-schedulers/economy-workers-v1.json" with { type: "json" };
import releaseConfiguration from "../config/release/environments.json" with { type: "json" };
const TARGETS = Object.fromEntries(Object.entries(releaseConfiguration.environments).map(([name, target]) => [name, target.supabase.projectRef]));
import { createInternalRunnerHeaders } from "./trigger-stock-market-tick.mjs";

const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const maxReceiptBytes = 4096;

export async function runEconomyWorkerTick({
  job,
  target,
  environment = process.env,
  fetchImpl = requestWorker,
  now = Date.now,
  nonceFactory = randomUUID,
}) {
  if (!Object.hasOwn(scheduler.jobs, job)) throw new Error("Unknown economy worker job.");
  const plan = scheduler.jobs[job];
  const origin = workerOrigin(target, environment);
  const url = new URL(`/functions/v1/${plan.functionSlug}`, origin).href;
  const headers = job === "business-operating-periods"
    ? signedBusinessHeaders(url, environment, now, nonceFactory)
    : standardFxHeaders(environment);
  const signal = AbortSignal.timeout(scheduler.timeoutMs);

  let response;
  try {
    response = await fetchImpl(url, { method: "POST", headers, redirect: "error", signal });
  } catch {
    throw new Error(signal.aborted ? "Worker request timed out." : "Worker request failed.");
  }

  const receipt = await readReceipt(response);
  const source = response.ok ? receipt : receipt?.summary;
  const counts = Object.fromEntries(plan.receiptCounts.flatMap((field) => {
    const count = source?.[field];
    return Number.isSafeInteger(count) && count >= 0 ? [[field, count]] : [];
  }));
  const confirmed = receipt?.ok === true &&
    Object.keys(counts).length === plan.receiptCounts.length &&
    counts.failedCount === 0;
  if (response.ok && !confirmed) throw new Error("Worker success receipt was invalid.");

  return { job, target, ok: response.ok && confirmed, status: response.status, counts };
}

function requestWorker(url, { method, headers, signal }) {
  const send = new URL(url).protocol === "https:" ? requestHttps : requestHttp;
  return new Promise((resolve, reject) => {
    const request = send(url, { method, headers, signal, agent: false }, (response) => {
      const status = response.statusCode;
      if (status >= 300 && status < 400) {
        response.destroy();
        reject(new Error("Worker request was redirected."));
        return;
      }
      resolve({
        ok: status >= 200 && status < 300,
        status,
        body: Readable.toWeb(response, {
          strategy: {
            highWaterMark: maxReceiptBytes,
            size: (chunk) => chunk.byteLength,
          },
        }),
      });
    });
    request.once("error", reject);
    request.end();
  });
}

function workerOrigin(target, environment) {
  if (target === "staging" || target === "production") {
    return `https://${TARGETS[target]}.supabase.co`;
  }
  if (target !== "disposable") throw new Error("Specify a disposable, staging, or production target.");

  let url;
  try {
    url = new URL(environment.SUPABASE_URL);
  } catch {
    throw new Error("Disposable SUPABASE_URL must be an explicit loopback origin with a port.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) || !localHosts.has(url.hostname) || !url.port ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("Disposable SUPABASE_URL must be an explicit loopback origin with a port.");
  }
  return url.origin;
}

function signedBusinessHeaders(url, environment, now, nonceFactory) {
  const publishableKey = String(environment.SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  const runnerSecret = String(environment.STOCK_MARKET_RUNNER_SECRET ?? "").trim();
  if (!publishableKey.startsWith("sb_publishable_") || !runnerSecret) {
    throw new Error("Business worker requires SUPABASE_PUBLISHABLE_KEY and STOCK_MARKET_RUNNER_SECRET.");
  }

  return createInternalRunnerHeaders({
    runnerName: "business-operations-worker",
    url,
    bodyText: "",
    publishableKey,
    runnerSecret,
    timestampSeconds: Math.floor(now() / 1000),
    nonce: nonceFactory(),
  });
}

function standardFxHeaders(environment) {
  const token = String(environment.ECONOVARIA_FX_SCHEDULER_TOKEN ?? "").trim();
  if (!/^[a-f0-9]{64}$/iu.test(token)) {
    throw new Error("Standard FX worker requires ECONOVARIA_FX_SCHEDULER_TOKEN.");
  }
  return { "x-econovaria-scheduler-token": token.toLowerCase() };
}

async function readReceipt(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxReceiptBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function main() {
  try {
    const [job, target, ...extra] = process.argv.slice(2);
    if (!job || !target || extra.length) {
      throw new Error("Usage: run-economy-worker-tick.mjs <job> <target>.");
    }
    const receipt = await runEconomyWorkerTick({ job, target });
    const output = receipt.ok ? process.stdout : process.stderr;
    output.write(`${JSON.stringify(receipt)}\n`);
    if (!receipt.ok) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: error.message })}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
