# Preludes

A trait's `prelude` lists steps for an agent to carry out before the trait is
checked, such as reading other files or the change's history. What the agent
finds is added to the evidence the check weighs.

## Configure the agent

Name the agent under `prelude` in `traits/config.json`:

- `kind`: `command` (the default) or `codex`.
- `command`: the program to run, from the workspace root.
- `args`: its arguments. The task's instructions go to the program on standard
  input, not as an argument.
- `timeoutSeconds`: the most time one task may take (default 600). When a task
  takes longer, Traits stops the program and every process it started. The trait
  is then not assessed.

With `kind: "command"`, the program prints what it found. A program that prints
a result as `claude -p --output-format json` does also reports what the task
cost, which counts against `--stop-after-cost`. When the result reports an error
(`is_error`, or a `subtype` other than `success`), the trait is not assessed.

With `kind: "codex"`, Traits runs `codex exec` and adds `--json`,
`--output-last-message <file>` and `-` to the arguments. What the task found is
the last message. The tokens it used come from the `turn.completed` event. The
trait is not assessed when Codex exits with an error, does not finish its turn,
or writes no last message.

## Count what preludes cost

`--stop-after-cost` counts what each prelude task costs. A cost is one of three
kinds:

- Reported: the agent reports it, as `claude -p` does. On a subscription this is
  a list-price estimate, not what you pay.
- Priced from tokens: the agent reports the tokens it used, and Traits prices
  them at the price of the model named in `model`. Codex reports no cost, so
  name its model here to count its tasks.
- Unpriced: neither. A run with a budget cannot keep it, and stops.

Traits reads model prices from
[LiteLLM's table](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)
and keeps them in `traits/.cache/prices.json` for 24 hours. When the table does
not list the model, Traits fetches it again, at most once a minute. When it
cannot fetch the table, it uses the copy it kept.

To set a price yourself, add it under `prices`, in US dollars for each million
tokens. A price set here is used even when the agent reports a cost:

```json
{
  "prelude": {
    "kind": "codex",
    "command": "codex",
    "args": ["exec", "--model", "gpt-5.5", "..."],
    "model": "gpt-5.5",
    "prices": {
      "gpt-5.5": { "input": 1.25, "cacheRead": 0.125, "output": 10 }
    }
  }
}
```

`cacheRead` and `cacheWrite` are the `input` price when you omit them. The run
report shows how many costs were reported, priced from tokens, or unpriced.

## Keep the agent read-only

The agent can do what its arguments let it do. Give it only what reading needs,
and turn off MCP servers, hooks and slash commands, because they can act on the
prompt.

For Claude Code:

```json
{
  "prelude": {
    "command": "claude",
    "args": [
      "-p",
      "--output-format",
      "json",
      "--restricted",
      "--permission-mode",
      "dontAsk",
      "--tools",
      "Read,Grep,Glob,Bash",
      "--allowedTools",
      "Read",
      "Grep",
      "Glob",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git show:*)",
      "--disallowedTools",
      "Bash(git * --output*)",
      "Bash(git * -o *)",
      "--disable-slash-commands",
      "--strict-mcp-config",
      "--settings",
      "{\"disableAllHooks\":true}"
    ],
    "timeoutSeconds": 300
  }
}
```

- `--restricted` makes Claude Code ignore the user, project and local settings
  files. Without it, the allow rules in your own settings also let commands run,
  so the list under `--allowedTools` does not limit the agent. It also keeps the
  file tools in the workspace. Managed settings and `--settings` still apply.
- `--tools` sets which tools exist, `--allowedTools` sets which of them run
  without a prompt, and `--permission-mode dontAsk` refuses all others.
  `--restricted` removes `Bash` unless `--tools` names it.
- Claude Code itself lets read-only commands, such as `cd`, `ls`, `grep` and
  `sed -n`, run without a rule. Commands that write, such as `sed -i` or
  `echo > file`, are refused.
- `git diff` and `git log` can write files with `--output`, so the
  `--disallowedTools` patterns refuse that.
- `--strict-mcp-config` without `--mcp-config` starts no MCP servers. Claude
  Code rejects it when an administrator has installed `managed-mcp.json`; leave
  it out in that case.

For Codex:

```json
{
  "prelude": {
    "kind": "codex",
    "command": "codex",
    "args": [
      "exec",
      "--ephemeral",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--config",
      "features.plugins=false",
      "--config",
      "features.apps=false",
      "--config",
      "web_search=\"disabled\"",
      "--config",
      "mcp_servers.<name>.enabled=false"
    ],
    "timeoutSeconds": 300
  }
}
```

- `--sandbox read-only` lets the commands Codex runs read, but not write.
- `--ephemeral` keeps the session out of Codex's history.
- Plugins and apps add MCP servers, so turn them off.
- `mcp_servers={}` does not remove servers. Turn off each server from
  `config.toml` that `codex mcp list` shows, by its name.
