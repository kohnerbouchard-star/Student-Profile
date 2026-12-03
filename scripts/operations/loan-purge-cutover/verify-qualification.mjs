import { readFileSync } from 'node:fs';
const rec=JSON.parse(readFileSync(process.argv[2],'utf8'));
if (String(rec.id)!==process.env.QUALIFICATION_RUN_ID ||
    rec.status!=='completed' || rec.conclusion!=='success' ||
    rec.display_title!=='Loan Purge qualify-bundles' ||
    rec.event!=='workflow_dispatch' || rec.head_branch!=='main' ||
    rec.head_sha!==process.env.GITHUB_SHA ||
    rec.path?.split('@')[0]!=='.github/workflows/loan-purge-production-cutover.yml' ||
    rec.head_repository?.full_name!==process.env.GITHUB_REPOSITORY) {
  throw Error('Bundle qualification is not a successful run of this Loan Purge workflow at the exact current main.');
}
