"""Read-only preflight for activating the reviewed main ruleset. Needs the gh CLI."""
from pathlib import Path
import json
import subprocess
import sys

REPO = 'kohnerbouchard-star/Student-Profile'
RULESET = Path(__file__).resolve().parents[2] / 'config/ci/main-checks.json'


def github(endpoint, pages=False):
    args = ['gh', 'api', '--method', 'GET']
    if pages:
        args += ['--paginate', '--slurp']
    return json.loads(subprocess.check_output([*args, 'repos/' + REPO + '/' + endpoint]))


def missing(checks, sha, required):
    incomplete = []
    for item in required:
        rows = [r for r in checks if r['name'] == item['context'] and r['head_sha'] == sha
                and r['app']['id'] == item['integration_id']]
        if len(rows) != 1 or rows[0]['conclusion'] != 'success' or rows[0]['status'] != 'completed':
            incomplete.append(item['context'])
    return incomplete


def heads():
    result = {'main': github('branches/main')['commit']['sha']}
    for page in github('pulls?state=open&base=main&per_page=100', True):
        for pr in page:
            result['PR ' + str(pr['number'])] = pr['head']['sha']
    return result


def main():
    policy = json.loads(RULESET.read_text())
    required = policy['rules'][0]['parameters']['required_status_checks']
    if any(r['name'] == policy['name'] for page in github('rulesets?per_page=100', True) for r in page):
        sys.exit('A matching ruleset already exists. Review it instead of creating a second one.')
    snapshot = heads()
    blocked = False
    for target, sha in snapshot.items():
        pages = github('commits/' + sha + '/check-runs?filter=latest&per_page=100', True)
        problems = missing([job for page in pages for job in page['check_runs']], sha, required)
        blocked |= bool(problems)
        print(target, sha, ', '.join(problems) or 'all four checks succeeded')
    if blocked or heads() != snapshot:
        sys.exit('Rollout blocked. Resolve missing or failed checks and recheck current commits.')
    print('Checks ready for owner review. This preflight has no write operation.')


if __name__ == '__main__':
    main()
