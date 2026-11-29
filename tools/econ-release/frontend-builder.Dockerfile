# syntax=docker/dockerfile:1
# Build outside the release job, from a tracked-source-only git archive of the reviewed commit.
# Supply NODE_BASE as a reviewed Debian/glibc Node image digest. Warm-up uses only synthetic
# public inputs. Qualify the resulting image by building the real package with network disabled,
# then register its immutable registry digest in the target owner policy.
ARG NODE_BASE
FROM ${NODE_BASE}
ARG NODE_BASE
RUN node -e 'if(!/@sha256:[a-f0-9]{64}$/.test(process.env.NODE_BASE) || process.version !== "v22.23.1") process.exit(1)' \
    && npm install --global --no-audit --no-fund vercel@58.1.0 \
    && test "$(vercel --version)" = "58.1.0"

# BuildKit mounts the exact Git archive transiently; source and synthetic build output
# are discarded in this layer. Only tool/dependency caches remain in the image.
RUN --mount=type=bind,source=.,target=/tracked,readonly <<'WARM'
set -eu
export HOME=/opt/econovaria/cache CI=1 VERCEL_TELEMETRY_DISABLED=1
mkdir -p "$HOME" /tmp/econ-warm
cp -a /tracked/. /tmp/econ-warm/
cd /tmp/econ-warm
test "$(cat .nvmrc)" = "22.23.1"
mkdir -m 700 .vercel
node -e 'require("fs").writeFileSync(".vercel/project.json", JSON.stringify({projectId:"prj_SyntheticOfflineBuilder",orgId:"team_SyntheticOfflineBuilder",projectName:"econovaria-build-fixture",settings:{createdAt:1700000000000,framework:null,nodeVersion:"22.x",rootDirectory:null,buildCommand:null,outputDirectory:null,installCommand:null}}))'
export ECONOVARIA_ENVIRONMENT=staging
export ECONOVARIA_PROJECT_REF=aaaaaaaaaaaaaaaaaaaa
export ECONOVARIA_SUPABASE_URL=https://aaaaaaaaaaaaaaaaaaaa.supabase.co
export ECONOVARIA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic_image_build
export ECONOVARIA_SOURCE_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
npm ci --no-audit --no-fund
vercel build --prod
test -s .vercel/output/config.json
test -s .vercel/output/static/runtime-config.env.js
rm -rf /tmp/econ-warm
chmod -R a+rX "$HOME"
WARM
