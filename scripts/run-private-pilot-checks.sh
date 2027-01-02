#!/usr/bin/env bash
# Synthetic CI/local rehearsal, never a production installer.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${ASTOR_LOCAL_TEST_ACK:-}" != "isolated-synthetic" ]; then
 printf '%s\n' 'Run only on an isolated computer/network with no patients or production credentials. Set ASTOR_LOCAL_TEST_ACK=isolated-synthetic.'
 exit 2
fi
for cmd in docker node npm openssl; do command -v "$cmd" >/dev/null || { echo "Required: $cmd"; exit 2; }; done
docker info >/dev/null 2>&1 || { echo 'Docker unavailable'; exit 2; }
node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)' || { echo 'Node 22+ required'; exit 2; }
CHROME="${CHROMIUM_PATH:-$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)}"
test -n "$CHROME" && test -x "$CHROME" || { echo 'Chrome/Chromium required (or set CHROMIUM_PATH)'; exit 2; }
# Exclusive loopback ports. Refuse existing service; never stop another stack.
node --input-type=module -e 'import net from "node:net";for(const port of [4173,54321,54322,54323,54324,54325,54327]){await new Promise((resolve,reject)=>{const s=net.createServer();s.once("error",()=>reject(Error("Port busy: "+port)));s.listen(port,"127.0.0.1",()=>s.close(resolve))})}'
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID SUPABASE_STACK SUPABASE_PROFILE SUPABASE_EXPERIMENTAL_STACK_ENABLED
BASE="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/astor-private-check.XXXXXX")"
chmod 700 "$BASE"
export NODE_PATH="$BASE/tools/node_modules"
CLI="$BASE/tools/node_modules/.bin/supabase"
WORK="$BASE/stack"
mkdir "$WORK"
npm install --prefix "$BASE/tools" --no-audit --no-fund --no-package-lock supabase@3.8.0 pg@8.23.1 playwright@1.58.2
STATUS="$WORK/status.env"
RECOVERY="$BASE/recovery"
mkdir -m 700 "$RECOVERY"
WORK2=""
export ASTOR_RECOVERY_EXPORT_DIR="$RECOVERY"
export ASTOR_RECOVERY_TEST_PASSWORD="Test-Only!$(openssl rand -hex 20)"
cleanup() {
  failed=0
  if [ -f "$WORK/supabase/config.jsonc" ]; then "$CLI" stop --workdir "$WORK" --no-backup >/dev/null 2>&1 || failed=1; fi
  if [ -n "$WORK2" ] && [ -f "$WORK2/supabase/config.jsonc" ]; then "$CLI" stop --workdir "$WORK2" --no-backup >/dev/null 2>&1 || failed=1; fi
  rm -f "$STATUS" "${WORK2:-$BASE}/status.env"; rm -rf "$RECOVERY"
  if [ "$failed" -eq 0 ]; then rm -rf "$BASE"; else echo "Synthetic local stack cleanup needs review: $BASE"; fi
}
trap cleanup EXIT
"$CLI" --version
"$CLI" init --workdir "$WORK"
PROJECT_ID="astor-test-$(openssl rand -hex 6)"
sed -i.bak "s/^  \"project_id\": .*/  \"project_id\": \"$PROJECT_ID\",/" "$WORK/supabase/config.jsonc"
rm -f "$WORK/supabase/config.jsonc.bak"
test ! -f "$WORK/supabase/.temp/project-ref"
# Copy only the staged verifier; never copy/deploy the OCR function or real data.
mkdir -p "$WORK/supabase/functions"
cp -R supabase/staging/functions/astor-trusted-verify "$WORK/supabase/functions/"
node -e 'const fs=require("node:fs"),p=process.argv[1],s=fs.readFileSync(p,"utf8");if(!s.startsWith("{")||/"functions"\s*:/.test(s))throw Error("Unexpected local config");fs.writeFileSync(p,s.replace("{","{\n  \"functions\": {\"astor-trusted-verify\": {\"verify_jwt\": false}}, "));' "$WORK/supabase/config.jsonc"
printf 'ASTOR_VERIFIER_MODE=synthetic-local\nASTOR_VERIFIER_ORIGIN=http://127.0.0.1:4173\n' > "$WORK/supabase/functions/.env"
# The runner is disposable, no production secrets nor link commands.
 "$CLI" config validate --workdir "$WORK" >/dev/null
if ! "$CLI" start --workdir "$WORK" --exclude realtime,studio,logflare,vector,supavisor,postgres-meta > "$WORK/start.log" 2>&1; then
  grep -Ei 'error|failed|unhealthy|timeout' "$WORK/start.log" | tail -20 || true
  exit 1
fi
"$CLI" status --workdir "$WORK" -o env --override-name api.url=ASTOR_CI_URL --override-name db.url=ASTOR_CI_DB --override-name auth.anon_key=ASTOR_CI_ANON --override-name auth.service_role_key=ASTOR_CI_SERVICE > "$STATUS"
chmod 600 "$STATUS"
if ! CHROMIUM_PATH="$CHROME" node tests/full-stack/test-local-services.mjs "$STATUS"; then
  docker logs "supabase_edge_runtime_$PROJECT_ID" 2>&1 | grep -F 'ASTOR_SYNTHETIC_DIAG' | tail -5 || true
  exit 1
fi
# Restore into an independently initialized empty local stack with distinct project id.
"$CLI" stop --workdir "$WORK" --no-backup >/dev/null 2>&1
rm -f "$WORK/supabase/config.jsonc"
WORK2="$BASE/restore"
mkdir "$WORK2"
"$CLI" init --workdir "$WORK2"
PROJECT_ID2="astor-restore-$(openssl rand -hex 6)"
sed -i.bak "s/^  \"project_id\": .*/  \"project_id\": \"$PROJECT_ID2\",/" "$WORK2/supabase/config.jsonc"
rm -f "$WORK2/supabase/config.jsonc.bak"
test ! -f "$WORK2/supabase/.temp/project-ref"
if ! "$CLI" start --workdir "$WORK2" --exclude realtime,studio,edge-runtime,logflare,vector,supavisor,postgres-meta > "$WORK2/start.log" 2>&1; then
  grep -Ei 'error|failed|unhealthy|timeout' "$WORK2/start.log" | tail -20 || true
  exit 1
fi
"$CLI" status --workdir "$WORK2" -o env --override-name api.url=ASTOR_CI_URL --override-name db.url=ASTOR_CI_DB --override-name auth.anon_key=ASTOR_CI_ANON --override-name auth.service_role_key=ASTOR_CI_SERVICE > "$WORK2/status.env"
chmod 600 "$WORK2/status.env"
node tests/full-stack/restore-selected-case.mjs "$WORK2/status.env" "$RECOVERY"
