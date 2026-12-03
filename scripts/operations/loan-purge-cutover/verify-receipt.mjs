import { readFileSync } from 'node:fs';
const [mode, file, other] = process.argv.slice(2);
const m = JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
const read = p => JSON.parse(readFileSync(p,'utf8'));
const p = read(file), x = Array.isArray(p) ? p.find(a=>a.slug===m.slug) : p;
if (!x || x.slug!==m.slug || x.verify_jwt!==false || !/^[a-f0-9]{64}$/.test(x.ezbr_sha256)) throw Error('Loan Purge provider receipt is invalid.');
if (mode==='baseline') {
  if (x.status!=='ACTIVE'||x.version!==m.productionBaseline.version||x.ezbr_sha256!==m.productionBaseline.digest) throw Error('Production worker baseline changed.');
} else if (mode==='bundle') {
  // bundleOnly is not a deployment; version and status are not live receipts.
} else if (mode==='deployed') {
  if (x.status!=='ACTIVE'||!Number.isSafeInteger(x.version)||x.version<=m.productionBaseline.version
    ||x.ezbr_sha256===m.productionBaseline.digest||x.import_map!==true) throw Error('New Loan Purge worker was not installed.');
} else if (mode==='match') {
  const y=read(other);
  if (x.status!=='ACTIVE'||x.version!==y.version||x.ezbr_sha256!==y.ezbr_sha256||x.id!==y.id) throw Error('Live Loan Purge worker does not match deployment receipt.');
} else throw Error('Invalid receipt type.');
if (mode==='match') console.log('Loan Purge worker version:',x.version);
