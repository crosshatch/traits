#!/usr/bin/env bash
set -euo pipefail

# Keep the cache outside the files being evaluated. Respect a checked-in snapshot on a cold start.
if [[ ! -f traits.json ]]; then
  echo "::error::Expected traits.json at the repository root."
  exit 1
fi
state="$RUNNER_TEMP/traits/state.lock"
mkdir -p "$RUNNER_TEMP/traits"
original=$(mktemp -d "$RUNNER_TEMP/traits/original.XXXXXX")
for file in traits.state traits.json; do
  if [[ -L "$file" || ( -e "$file" && ! -f "$file" ) ]]; then
    echo "::error::Expected a regular file at $file"
    exit 1
  fi
  if [[ -f "$file" ]]; then cp -p "$file" "$original/"; fi
done

trap '
  if [[ -f "$original/traits.json" ]]; then mv "$original/traits.json" traits.json; fi
  if [[ -f "$original/traits.state" ]]; then
    mv "$original/traits.state" traits.state
  else
    rm -f traits.state
  fi
  rmdir "$original"
' EXIT

baseline="$original/traits.state"
if [[ "$RESTORED" == true ]]; then
  baseline="$state"
  cp "$state" traits.state
fi

args=(--budget "$BUDGET")
if [[ "$CONFIRM" == true || -n "$AGENT_MODEL" ]]; then
  : "${OPENROUTER_API_KEY:?OpenCode requires an OpenRouter API key}"
  export PATH="$RUNNER_TEMP/traits-agent/node_modules/.bin:$PATH"
  export OPENCODE_DISABLE_PROJECT_CONFIG=1
  OPENCODE_CONFIG_CONTENT=$(jq -n --arg model "openrouter/${AGENT_MODEL:-openai/gpt-5.4-mini}" \
    '{model: $model, permission: {"*": "deny", read: "allow", glob: "allow", grep: "allow"}}')
  export OPENCODE_CONFIG_CONTENT
  jq '.agent = {command: "opencode", args: ["run", "--standalone", "--agent", "plan"], timeout: "5 minutes"}' \
    "$original/traits.json" > traits.json
  if [[ "$CONFIRM" == true ]]; then args+=(--after confirm); fi
fi

status=0
node "$GITHUB_ACTION_PATH/packages/traits/Cli/main.ts" evaluate "${args[@]}" || status=$?
if [[ "$CACHE" == true && -f traits.state ]] && ! cmp -s traits.state "$baseline"; then
  cp traits.state "$state"
  echo "changed=true" >> "$GITHUB_OUTPUT"
fi
exit "$status"
