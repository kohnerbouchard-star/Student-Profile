import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync,mkdtempSync,readFileSync,rmSync,statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertTrustedIpHeaderMutation,createTrustedIpHeaderLease,trustedIpHeaderSetting,
} from './trusted-ip-header-lease.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const signedHeader = 'x-real-ip';
const previousHeader = 'cf-connecting-ip';

function harness(t, initial) {
  const directory = mkdtempSync(join(tmpdir(),'task05-ip-header-lease-'));
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const receiptPath = join(directory,'header.json');
  const state = {value:initial};
  const events = [];
  const receipt = () => JSON.parse(readFileSync(receiptPath,'utf8'));
  const dependencies = {
    head:'a'.repeat(40),runId:'42',receiptPath,
    listSecrets:async () => [{name:trustedIpHeaderSetting,value:state.value}],
    setHeaderValue:async value => {
      assertTrustedIpHeaderMutation('POST',[{name:trustedIpHeaderSetting,value}]);
      events.push(['write',value]);
      state.value = digest(value);
    },
    wait:async () => {},
  };
  const hooks = phase => ({
    beforeWrite:async () => { events.push(['capture',phase]); },
    recordWrite:() => {
      assert.equal(receipt().originalDigest,digest(receipt().original));
      assert.ok(['armed','leased'].includes(receipt().status));
      events.push(['journal',phase]);
    },
  });
  return {state,events,receiptPath,receipt,dependencies,hooks,
    lease:createTrustedIpHeaderLease(dependencies)};
}

test('known existing x-real-ip literals and digests require neither a write nor a journal', async t => {
  for (const literal of [signedHeader,`${signedHeader}\n`,`${signedHeader}\r\n`]) {
    for (const observed of [literal,digest(literal)]) {
      const {lease,events,receiptPath} = harness(t,observed);
      assert.equal(await lease.enable(),'NOT_REQUIRED');
      assert.equal(await lease.restore(),'NOT_REQUIRED');
      assert.deepEqual(events,[]);
      assert.equal(existsSync(receiptPath),false);
    }
  }
});

test('the original literal is armed privately before each separately fenced transition', async t => {
  for (const original of [previousHeader,`${previousHeader}\n`,`${previousHeader}\r\n`]) {
    for (const observed of [original,digest(original)]) {
      const {lease,state,events,receiptPath,receipt,hooks} = harness(t,observed);
      assert.equal(await lease.enable(hooks('enable')),'LEASED');
      assert.equal(state.value,digest(signedHeader));
      assert.equal(receipt().original,original);
      assert.equal(receipt().temporaryDigest,digest(signedHeader));
      assert.equal(statSync(receiptPath).mode & 0o777,0o600);
      assert.equal(await lease.restore(hooks('restore')),'RESTORED');
      assert.equal(await lease.restore(),'RESTORED');
      assert.equal(state.value,digest(original));
      assert.equal(receipt().status,'restored');
      assert.deepEqual(events,[
        ['capture','enable'],['journal','enable'],['write',signedHeader],
        ['capture','restore'],['journal','restore'],['write',original],
      ]);
    }
  }
});

test('an unreviewed baseline and writes without generation hooks fail closed', async t => {
  const unknown = harness(t,'x-forwarded-for');
  await assert.rejects(unknown.lease.enable(unknown.hooks('enable')),/unreviewed baseline/u);
  assert.deepEqual(unknown.events,[]);
  assert.equal(existsSync(unknown.receiptPath),false);
  const known = harness(t,previousHeader);
  await assert.rejects(known.lease.enable(),/separate generation accounting/u);
  assert.equal(existsSync(known.receiptPath),false);
  await known.lease.enable(known.hooks('enable'));
  await assert.rejects(known.lease.restore(),/separate generation accounting/u);
  assert.equal(known.state.value,digest(signedHeader));
  await known.lease.restore(known.hooks('restore'));
});

test('admission rechecks ownership after the callback without writing to a changed setting', async t => {
  const {lease,state,events,receiptPath,hooks} = harness(t,previousHeader);
  const replaced = 'external-header-setting';
  await assert.rejects(lease.enable({
    ...hooks('enable'),
    async beforeWrite() { state.value = replaced; },
  }),/changed during admission/u);
  assert.equal(state.value,replaced);
  assert.deepEqual(events,[]);
  assert.equal(existsSync(receiptPath),false);
});

test('restoration compares the exact owned digest and never overwrites an outside replacement', async t => {
  const {lease,state,events,hooks} = harness(t,previousHeader);
  await lease.enable(hooks('enable'));
  const replaced = `${signedHeader}\r\n`;
  await assert.rejects(lease.restore({
    ...hooks('restore'),
    async beforeWrite() { state.value = digest(replaced); },
  }),/changed outside this run/u);
  assert.equal(state.value,digest(replaced));
  assert.equal(events.filter(([event]) => event === 'write').length,1);
});

test('a lost response with delayed provider evidence still restores exactly once', async t => {
  const {dependencies,state,events,receipt,hooks} = harness(t,`${previousHeader}\n`);
  const lease = createTrustedIpHeaderLease({
    ...dependencies,
    setHeaderValue:async value => {
      if (value === signedHeader) throw new Error('response lost');
      await dependencies.setHeaderValue(value);
    },
    wait:async () => { state.value = digest(signedHeader); },
  });
  await assert.rejects(lease.enable(hooks('enable')),/response lost/u);
  assert.equal(receipt().status,'armed');
  assert.equal(await lease.restore(hooks('restore')),'RESTORED');
  assert.equal(state.value,digest(`${previousHeader}\n`));
  assert.deepEqual(events,[
    ['capture','enable'],['journal','enable'],
    ['capture','restore'],['journal','restore'],['write',`${previousHeader}\n`],
  ]);
  assert.equal(await lease.restore(),'RESTORED');
});

test('transport accepts only the one reviewed setting and the exact permitted write values', () => {
  for (const header of [signedHeader,previousHeader,`${previousHeader}\n`,`${previousHeader}\r\n`]) {
    assert.doesNotThrow(() => assertTrustedIpHeaderMutation('POST',[{name:trustedIpHeaderSetting,value:header}]));
  }
  const valid = {name:trustedIpHeaderSetting,value:signedHeader};
  for (const packet of [[],[valid,valid],[{...valid,name:'ECONOVARIA_OTHER_SECRET'}],
    [{...valid,value:'x-forwarded-for'}],[{...valid,value:`${signedHeader}\n`}],
    [{...valid,extra:true}]]) {
    assert.throws(() => assertTrustedIpHeaderMutation('POST',packet),/Unreviewed/u);
  }
  assert.throws(() => assertTrustedIpHeaderMutation('DELETE',[valid]));
});
