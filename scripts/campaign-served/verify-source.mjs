import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const protectedPaths = ['backend/src', 'backend/supabase/functions', 'backend/supabase/config.toml'];

export function verifyCampaignSource(event, env, cwd) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  const { base, head } = event.pull_request ?? {};
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_EVENT_NAME, 'pull_request');
  assert.equal(base?.ref, 'main');
  assert.equal(base.repo.full_name, 'kohnerbouchard-star/Student-Profile');
  assert.equal(base.repo.full_name, env.GITHUB_REPOSITORY);
  for (const commit of [base.sha, head?.sha]) {
    assert.match(commit, /^[a-f0-9]{40}$/);
    assert.equal(git('rev-parse', '--verify', commit + '^{commit}'), commit);
  }
  assert.equal(head.sha, env.CAMPAIGN_HEAD_SHA);
  assert.equal(head.sha, git('rev-parse', 'HEAD'));
  // Validate both the immutable PR difference and the post-install working tree.
  // A missing object or a failed git command must never mean "no differences".
  git('diff', '--quiet', '--no-ext-diff', base.sha, head.sha, '--', ...protectedPaths);
  git('diff', '--quiet', '--no-ext-diff', 'HEAD', '--', ...protectedPaths);
  assert.equal(git('ls-files', '--others', '--exclude-standard', '--', ...protectedPaths), '');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    verifyCampaignSource(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')), process.env, process.cwd());
  } catch {
    console.error('Campaign qualification requires the exact PR head and unchanged main backend.');
    process.exitCode = 1;
  }
}
