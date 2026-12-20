"""Select reviewed validation jobs from immutable Git data without running suite code."""
from pathlib import Path
import json
import os
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SUITES = 'config/ci/suites/'
WORKFLOWS = '.github/workflows/'
SHA = re.compile('[0-9a-f]{40}')
DEFAULT_TYPES = ('opened', 'reopened', 'synchronize')


def glob_regex(pattern):
    # The migrated selectors use literal paths, *, ** and ordered exclusions.
    if any(c in pattern for c in '?[]{}+'):
        raise ValueError(f'Unsupported path pattern {pattern}')
    return re.escape(pattern).replace(r'\*\*/', '(?:.*/)?').replace(r'\*\*', '.*').replace(r'\*', '[^/]*')


def matches(paths, patterns):
    rules = [(p.startswith('!'), re.compile(glob_regex(p.removeprefix('!')))) for p in patterns]
    for path in paths:
        for negative, rule in reversed(rules):
            if rule.fullmatch(path):
                if not negative:
                    return True
                break
    return False


def changed_files(event, base, head):
    if not SHA.fullmatch(head) or not SHA.fullmatch(base):
        raise ValueError('The event must include immutable Git SHAs')
    if base == '0' * 40:
        if event != 'push':
            raise ValueError('Missing PR base')
        return None
    if event == 'pull_request':
        base = subprocess.check_output(['git', 'merge-base', base, head], text=True).strip()
    raw = subprocess.check_output(['git', 'diff', '--name-status', '-M100%', '-z', base, head, '--'])
    return normalize_diff(raw)


def normalize_diff(raw):
    # An unchanged file moved into the suite catalog is the same logical
    # selector. Real edits, both sides of renames and deletions remain visible.
    parts = iter(raw.decode('utf-8').split('\0'))
    files = set()
    for status in parts:
        if not status:
            break
        first = next(parts)
        if status.startswith('R'):
            second = next(parts)
            if status == 'R100' and first.startswith(WORKFLOWS) and second == SUITES + first[len(WORKFLOWS):]:
                continue
            files.add(second)
        files.add(first)
    return files | {WORKFLOWS + path[len(SUITES):] for path in files if path.startswith(SUITES)}


def select(catalog, event, payload, branch, files):
    if event == 'workflow_dispatch':
        data = payload.get('inputs') or {}
        suite = data.get('suite', '')
        if suite not in catalog or 'workflow_dispatch' not in catalog[suite]['events']:
            raise ValueError('Choose a dispatchable suite listed in docs/operations/ci-validation.md')
        required = catalog[suite]['events']['workflow_dispatch'].get('inputs', {})
        for field, meta in required.items():
            if meta.get('required') and not data.get(field):
                raise ValueError(f'{field} required by {suite}')
        return {suite}
    if event not in ('pull_request', 'push'):
        raise ValueError('Unsupported event')
    selected = set()
    for suite, record in catalog.items():
        if event not in record['events']:
            continue
        rules = record['events'][event]
        if event == 'pull_request' and payload['action'] not in rules.get('types', DEFAULT_TYPES):
            continue
        if 'branches' in rules and branch not in rules['branches']:
            continue
        if files is None or 'paths' not in rules or matches(files, rules['paths']) or SUITES + suite + '.yml' in files:
            selected.add(suite)
    return selected


def plan(catalog, family, event, payload, branch, files):
    suites = select(catalog, event, payload, branch, files)
    jobs = {group: set() for group in ('source', 'database', 'browser', 'connected', 'marketplace')}
    for suite in suites:
        for group, ids in catalog[suite]['jobs'].items():
            if event != 'workflow_dispatch' and family != ('browser' if group in ('connected', 'browser') else 'domain'):
                continue
            for key in ids:
                # Match the original scope of job conditions, including the
                # one-off FX rehearsal. Never infer acceptance from a skipped job.
                if key.endswith('__durable-database') and event != 'pull_request':
                    continue
                if suite == 'task9-disposable-mixed-qualification':
                    pr = payload.get('pull_request', {})
                    if not (pr.get('number') == 1131 and
                            pr['head']['ref'] == 'test/task9-disposable-mixed-qualification-20261210' and
                            pr['head']['repo']['full_name'] == payload['repository']['full_name']):
                        continue
                if suite == 'fx-temporal-cutover-qualification':
                    pr = payload.get('pull_request', {})
                    if not (pr.get('number') == 1005 and pr.get('draft') and
                            pr['head']['ref'] == 'fix/fx-bootstrap-temporal-provenance' and
                            pr['head']['repo']['full_name'] == payload['repository']['full_name']):
                        continue
                jobs[group].add(key)
    return {group: sorted(ids) for group, ids in jobs.items()}


def main(family):
    event = os.environ['GITHUB_EVENT_NAME']
    payload = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())
    pr = payload.get('pull_request')
    branch = pr['base']['ref'] if pr else os.environ['GITHUB_REF_NAME']
    head = pr['head']['sha'] if pr else os.environ['GITHUB_SHA']
    if subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip() != head:
        raise ValueError('Checkout differs from the triggering source')
    files = None if event == 'workflow_dispatch' else changed_files(event, pr['base']['sha'] if pr else payload['before'], head)
    catalog = json.loads((ROOT/'config/ci/catalog.json').read_text())
    jobs = plan(catalog, family, event, payload, branch, files)
    if event == 'workflow_dispatch' and not any(jobs.values()):
        raise ValueError('The requested manual suite has no runnable jobs')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as out, open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
        print(f'### {family.title()} validation for {head}', file=summary)
        selected = select(catalog, event, payload, branch, files)
        print("check_player_scope=" + str('player-terminal-verify' in selected).lower(), file=out)
        for group, ids in jobs.items():
            print(f'{group}=' + json.dumps(ids, separators=(',', ':')), file=out)
            print(f"- {group} ({len(ids)}): " + (', '.join(ids) or 'no applicable changes'), file=summary)


if __name__ == '__main__':
    main(sys.argv[1])
