#!/usr/bin/env bash
set -euo pipefail

# Run the real CLI in a separate consumer repository with an offline provider.
export GITHUB_ACTION_PATH="$PWD"
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export RUNNER_TEMP="$sandbox" GITHUB_OUTPUT="$sandbox/output"
export CI=true DO_NOT_TRACK=1 OPENAI_API_KEY=test BUDGET=1 CONFIRM=false AGENT_MODEL="" CACHE=true
git init -q "$sandbox/repo"
cd "$sandbox/repo"
mkdir traits
echo '{"models":{"decision":"openai/example"},"include":["*.ts"]}' > traits.json
printf '%s\n' '---' 'name: example' 'purpose: Example' 'assertion: Avoid bad.' '---' > traits/example.md
echo bad > a.ts

cat > "$sandbox/provider.mjs" <<'JS'
import { appendFileSync } from "node:fs"
globalThis.fetch = async (request) => {
  const url = new URL(request.url ?? request)
  if (url.hostname === "registry.npmjs.org") return Response.json({ version: "0.0.1" })
  if (url.hostname !== "api.openai.com") throw Error(url)
  appendFileSync(process.env.RUNNER_TEMP + "/calls", "x")
  return Response.json({
    answers: [{
      type: "choice", name: "0:example", choice: "violation", confidence: 1,
      probabilities: [
        { value: "compliant", probability: 0 },
        { value: "violation", probability: 1 },
        { value: "not-applicable", probability: 0 }
      ]
    }],
    usage: { input_tokens: 12, output_tokens: 3 }
  })
}
JS
export NODE_OPTIONS="--import=\"$sandbox/provider.mjs\""

expect_violation() {
  local status=0
  : > "$GITHUB_OUTPUT"
  RESTORED="$1" bash "$GITHUB_ACTION_PATH/.github/evaluate.sh" || status=$?
  [[ "$status" == 1 && ! -e traits.state ]]
  [[ "$(cat "$sandbox/calls")" == "$2" ]]
}

expect_violation false x
grep -qx 'changed=true' "$GITHUB_OUTPUT"
test -s "$RUNNER_TEMP/traits/state.lock"
expect_violation true x
test ! -s "$GITHUB_OUTPUT"
echo changed > a.ts
expect_violation true xx
grep -qx 'changed=true' "$GITHUB_OUTPUT"
