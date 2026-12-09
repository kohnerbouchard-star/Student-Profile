import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { renderAtomicApply } from './migrations.mjs';
import { attestPurgerBody } from './purger.mjs';
import { sourceInputs } from './run.mjs';

const source = process.env.AUDIT_MESSAGING_SOURCE_CHECKOUT ??
  fileURLToPath(new URL('../../../../messaging-source',import.meta.url));
const inputs = sourceInputs(source);

test('the ordered exact pair is reconciled against both reviewed ledger states', () => {
  assert.equal(inputs.ledger.expected.length,474);
  assert.deepEqual(inputs.ledger.approved.map(row=>row.version),['20261208220400','20261208220500']);
  assert.match(inputs.ledger.approved[1].source,/^-- Local review only/u);
  assert.match(inputs.ledger.approved[1].executable,/^set local lock_timeout/u);
  const sql = renderAtomicApply(inputs.ledger);
  assert.ok(sql.indexOf('create table public.message_player_friendships') <
    sql.indexOf('insert into private.game_data_purge_table_registry'));
  assert.match(sql,/if not installed_before then/u);
  assert.match(sql,/ledgerCount',476/u);
  assert.match(sql,/auth\.sessions where not_after is null/u);
  assert.match(sql,/get_game_data_purge_registry_digest_v1\(\)/u);
});

test('the 4-file purger artifact is fully verified, including import metadata', async () => {
  const response = rows => {
    const boundary = 'reviewed-messaging-purger';
    const sourceParts = rows.flatMap(([path,bytes]) => [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\nSupabase-Path: ${path.slice('backend/supabase/'.length)}\r\n\r\n`),
      bytes,Buffer.from('\r\n'),
    ]);
    return new Response(Buffer.concat([...sourceParts,Buffer.from(`--${boundary}--\r\n`)]),
      {headers:{'Content-Type':'multipart/form-data; boundary='+boundary}});
  };
  const verified = await attestPurgerBody(response([...inputs.purge.files]),inputs.purge);
  assert.equal(verified.sourceFileCount,4);
  assert.equal(verified.sourceGraphSha256,'9e758f3b4114ea97f544a5b60993b30aadc4fd3f3ba9c26c6a9c3a293a2793fb');
  const [entry,...remaining] = [...inputs.purge.files];
  await assert.rejects(attestPurgerBody(response(remaining),inputs.purge),/incomplete/u);
  await assert.rejects(attestPurgerBody(response([entry,...remaining,entry]),inputs.purge),/duplicate/u);
  await assert.rejects(attestPurgerBody(response([[entry[0],Buffer.from('wrong')],...remaining]),inputs.purge),/differs from Git/u);
});
