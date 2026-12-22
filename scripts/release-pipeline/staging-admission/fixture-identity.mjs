import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import configuration from '../../../config/release/environments.json' with { type: 'json' };
import { digest, stable } from '../common.mjs';
import { createIngress } from '../ingress.mjs';
import { openPreparationController } from './inspect.mjs';

const target = configuration.environments.staging;
export const callers = target.maintenance.externalCallers;
export const identity = {
  environment: 'staging', projectRef: target.supabase.projectRef, sourceCommit: 'a'.repeat(40),
  releaseId: 'release-aaaaaaaaaaaa-bbbbbbbbbbbbbbbb', runId: '11', runAttempt: '1'
};
export const binding = digest({ ...identity, protocol: 'database-preparation-v1' });

export function signedFixture(dir, inspector) {
  const env = { RELEASE_ENVIRONMENT: 'staging', GITHUB_RUN_ID: identity.runId, GITHUB_RUN_ATTEMPT: identity.runAttempt,
    RELEASE_INGRESS_ORIGIN: 'https://controller.invalid', RELEASE_INGRESS_HMAC: randomBytes(32).toString('hex') };
  const bindings = new Map(target.maintenance.externalCallers.map(id => [id, { enabled: false,
    handle() { throw Error('Unexpected preparation dispatch'); } }]));
  const options = { file: dir + '/controller.sqlite', identity, key: env.RELEASE_INGRESS_HMAC, bindings };
  let controller = openPreparationController({ ...options, initialize: true }, inspector);
  const client = createIngress({ target, preparation: true, env,
    manifest: { id: identity.releaseId, source: { commit: identity.sourceCommit } },
    request: (url, init) => controller.control(new Request(url, init)),
    save: async ({ checkpoint }) => {
      const file = dir + '/checkpoint.json';
      await writeFile(file, stable(checkpoint), { flag: 'wx', mode: 0o600 });
      return { sha256: digest(checkpoint), readbackSha256: digest(JSON.parse(await readFile(file, 'utf8'))),
        retentionUntil: new Date(Date.now() + 86400000).toISOString() };
    } });
  return { client, restart() { controller.close(); controller = openPreparationController(options, inspector); },
    close() { controller.close(); } };
}
