#!/usr/bin/env bash
# Disposable training session, never a hosted or production installer.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${ASTOR_LOCAL_TEST_ACK:-}" != "isolated-synthetic" ]; then
  echo 'Requires an isolated test PC/VM, no real patients, no production credentials. ASTOR_LOCAL_TEST_ACK=isolated-synthetic'; exit 2
fi
MODE="${1:-interactive}"
case "$MODE" in interactive|--smoke) ;; *) echo 'Usage: start-private-pilot-demo.sh [--smoke]'; exit 2;; esac
for cmd in docker node npm openssl; do command -v "$cmd" >/dev/null || { echo "Required: $cmd"; exit 2; }; done
node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)' || { echo 'Node 22+ required'; exit 2; }
# Never operate a remote daemon or other project. Docker 28+ closes older localhost L2 exposure.
if [ -n "${DOCKER_HOST:-}" ] || [ -n "${DOCKER_CONTEXT:-}" ]; then echo 'Use an explicitly local Docker context with no overrides.'; exit 2; fi
docker context inspect "$(docker context show)" --format '{{.Endpoints.docker.Host}}' | grep -Eq '^(unix:///|npipe:////\./pipe/)' || { echo 'Local Docker socket required'; exit 2; }
docker version --format '{{.Server.Version}}' | node -e 'let s="";process.stdin.on("data",v=>s+=v);process.stdin.on("end",()=>{if(!/^\d+\./.test(s)||Number(s.split(".")[0])<28)process.exit(1)})' || { echo 'Docker Engine 28+ required'; exit 2; }
node --input-type=module -e 'import net from "node:net";for(const port of [4173,54321,54322,54323,54324,54325,54327]){await new Promise((resolve,reject)=>{const s=net.createServer();s.once("error",()=>reject(Error("Port busy: "+port)));s.listen(port,"127.0.0.1",()=>s.close(resolve))})}'
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID SUPABASE_STACK SUPABASE_PROFILE SUPABASE_EXPERIMENTAL_STACK_ENABLED SUPABASE_SERVICES_HOSTNAME SUPABASE_YES
export SUPABASE_TELEMETRY_DISABLED=1
BASE="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/astor-interactive.XXXXXX")"
chmod 700 "$BASE"
WORK="$BASE/stack"; mkdir "$WORK"
ID="astor-demo-$(openssl rand -hex 8)"; NETWORK="$ID-net"
CLI="$BASE/tools/node_modules/.bin/supabase"
STATUS="$WORK/status.env"; NET_CREATED=0; STARTED=0
cleanup() {
  fail=0
  if [ "$STARTED" = 1 ]; then "$CLI" stop --workdir "$WORK" --no-backup --network-id "$NETWORK" >/dev/null 2>&1 || fail=1; fi
  if [ "$NET_CREATED" = 1 ] && docker network inspect "$NETWORK" >/dev/null 2>&1; then docker network rm "$NETWORK" >/dev/null 2>&1 || fail=1; fi
  rm -f "$STATUS"
  if [ "$fail" = 0 ]; then rm -rf "$BASE"; echo 'Synthetic demo cleaned up.'; else echo "Synthetic demo cleanup needs review: $ID ($BASE)"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
npm install --prefix "$BASE/tools" --no-audit --no-fund --no-package-lock supabase@3.8.0 pg@8.23.1 playwright@1.58.2
export NODE_PATH="$BASE/tools/node_modules"
"$CLI" init --workdir "$WORK"
sed -i.bak "s/^  \"project_id\": .*/  \"project_id\": \"$ID\",/" "$WORK/supabase/config.jsonc"; rm -f "$WORK/supabase/config.jsonc.bak"
test ! -f "$WORK/supabase/.temp/project-ref"
mkdir -p "$WORK/supabase/functions"
cp -R supabase/staging/functions/astor-trusted-verify "$WORK/supabase/functions/"
node -e 'const fs=require("node:fs"),p=process.argv[1],s=fs.readFileSync(p,"utf8");if(!s.startsWith("{")||/"functions"\s*:/.test(s))throw Error("Unexpected local config");fs.writeFileSync(p,s.replace("{","{\n  \"functions\": {\"astor-trusted-verify\": {\"verify_jwt\": false}}, "));' "$WORK/supabase/config.jsonc"
printf 'ASTOR_VERIFIER_MODE=synthetic-local\nASTOR_VERIFIER_ORIGIN=http://127.0.0.1:4173\n' > "$WORK/supabase/functions/.env"
"$CLI" config validate --workdir "$WORK" >/dev/null
# Supabase-recommended dedicated bridge with default host binding set to loopback.
docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$NETWORK" >/dev/null
NET_CREATED=1
test "$(docker network inspect "$NETWORK" --format '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}')" = "127.0.0.1"
STARTED=1
if ! "$CLI" start --workdir "$WORK" --network-id "$NETWORK" --exclude realtime,studio,logflare,vector,supavisor,postgres-meta > "$WORK/start.log" 2>&1; then
  grep -Ei 'error|failed|unhealthy|timeout' "$WORK/start.log" | tail -10 || true; exit 1
fi
# Validate *actual* exposed port bindings before seeding even fictional users.
mapfile -t containers < <(docker ps --filter "network=$NETWORK" --format '{{.ID}}')
test "${#containers[@]}" -gt 0
docker inspect "${containers[@]}" | node scripts/verify-demo-bindings.mjs "$ID" "$NETWORK"
"$CLI" status --workdir "$WORK" -o env --override-name api.url=ASTOR_CI_URL --override-name db.url=ASTOR_CI_DB --override-name auth.anon_key=ASTOR_CI_ANON --override-name auth.service_role_key=ASTOR_CI_SERVICE > "$STATUS"
chmod 600 "$STATUS"
node scripts/private-pilot-demo.mjs "$STATUS" "$MODE"
