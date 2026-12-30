#!/usr/bin/env bash
# Runs the real workflow in a throwaway self-hosted n8n, with the Claude API, Gmail and Google
# Sheets replaced by scripts/mock-server.mjs, and posts the 5 sample leads plus the edge cases.
# Needs n8n installed (npm install n8n) and N8N_BIN pointing at it, or n8n on PATH.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
N8N_BIN="${N8N_BIN:-n8n}"
work="$(mktemp -d)"
export N8N_USER_FOLDER="$work" N8N_PORT="${N8N_PORT:-5688}" MOCK_PORT="${MOCK_PORT:-5899}"
export N8N_LISTEN_ADDRESS="${N8N_LISTEN_ADDRESS:-127.0.0.1}" N8N_DIAGNOSTICS_ENABLED=false N8N_PERSONALIZATION_ENABLED=false N8N_RUNNERS_ENABLED=true N8N_LOG_LEVEL=warn
cleanup() { kill "${n8n_pid:-}" "${mock_pid:-}" 2>/dev/null || true; }
trap cleanup EXIT

node "$here/scripts/mock-server.mjs" > "$work/mock.log" 2>&1 & mock_pid=$!
node "$here/scripts/make-test-workflow.mjs" "$here/workflow/lead-scoring-gmail-drafts.json" "$work/test-workflow.json" "$MOCK_PORT"
"$N8N_BIN" import:workflow --input="$work/test-workflow.json" > "$work/import.log" 2>&1
"$N8N_BIN" publish:workflow --id=leadScoringTest01 > "$work/publish.log" 2>&1
"$N8N_BIN" start > "$work/n8n.log" 2>&1 & n8n_pid=$!

url="http://127.0.0.1:$N8N_PORT/webhook/lead-intake"
for i in $(seq 1 90); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{"probe":true}' "$url" || true)
  [ "$code" = "200" ] && break
  sleep 2
done
[ "$code" = "200" ] || { echo "n8n webhook did not come up"; tail -40 "$work/n8n.log"; exit 1; }

# The probe above has no email, so it is itself logged as a Needs review row.
node "$here/scripts/post-samples.mjs" "$url" "http://127.0.0.1:$MOCK_PORT" "$here/samples/sample-leads.json" "$here/samples/edge-cases.json"
