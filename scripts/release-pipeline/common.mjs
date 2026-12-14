import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
export function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

export const COMMIT = /^[a-f0-9]{40}$/u;
export const HASH = /^[a-f0-9]{64}$/u;
export const hash = value => createHash('sha256').update(value).digest('hex');
export const digest = value => hash(stable(value));
export const loadJson = async file => JSON.parse(await readFile(file, 'utf8'));
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export class ReleaseError extends Error {
  constructor(code, message, details) {
    super(message); this.name = 'ReleaseError'; this.code = code; this.details = details;
  }
}
export function demand(condition, code, message, details) {
  if (!condition) throw new ReleaseError(code, message, details);
}
export async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, file);
}

// Error output deliberately excludes child stdout/stderr: providers sometimes
// include credentials and SQL values in errors. Only successful output is read.
export async function run(command, args = [], { cwd, env = process.env, input,
  timeoutMs = 120000, maxBytes = 64 * 1024 * 1024 } = {}) {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = []; let bytes = 0; let finished = false;
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(new ReleaseError('COMMAND_TIMEOUT', `${path.basename(command)} exceeded its time limit.`)); }, timeoutMs);
    function finish(error, result) { if (finished) return; finished = true; clearTimeout(timer); error ? reject(error) : resolve(result); }
    child.on('error', () => finish(new ReleaseError('COMMAND_UNAVAILABLE', `${path.basename(command)} could not start.`)));
    child.stdout.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) { child.kill('SIGKILL'); finish(new ReleaseError('COMMAND_OUTPUT_LIMIT', 'Command output exceeded its limit.')); }
      else chunks.push(chunk);
    });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('close', code => finish(code === 0 ? null : new ReleaseError('COMMAND_FAILED', `${path.basename(command)} failed with exit code ${code}.`), Buffer.concat(chunks).toString('utf8')));
    child.stdin.end(input);
  });
}
