import { readFileSync } from 'node:fs';
const file = process.argv[2];
if (!file) throw new Error('Supply the provider inventory file');
const input = JSON.parse(readFileSync(file, 'utf8'));
const functions = Array.isArray(input) ? input : input.functions;
if (!Array.isArray(functions)) throw new Error('Unexpected provider inventory format');
const found = functions.filter((entry) => entry.slug === 'campaign-orchestrator');
if (found.length !== 1 || found[0].status !== 'ACTIVE' ||
    found[0].version !== 9 || found[0].verify_jwt !== false ||
    found[0].ezbr_sha256 !== '912716cd35d6641a9f152f5d16c9c3cad58ef730e42aaadda7e7c062650cc735') {
  throw new Error('Production Campaign worker differs from the expected baseline');
}
console.log('Read-only check matched the current Campaign production worker.');
