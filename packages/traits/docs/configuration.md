---
title: traits.json
description: Every setting in traits.json, the project's Traits configuration.
section: Reference
order: 3
---

# traits.json

`traits.json` at the root of the repository configures Traits for the project.
Only `models.decision` is required. Point `$schema` at the package's schema for
validation and completion in your editor.

```json
{
  "$schema": "./node_modules/traits/traits.schema.json",
  "models": {
    "decision": "openrouter/<model>"
  },
  "agent": "claude"
}
```

| Setting           | Default        | Meaning                                                                                                                                                                                         |
| ----------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$schema`         | none           | The JSON Schema editors validate the file against, such as `./node_modules/traits/traits.schema.json`.                                                                                          |
| `models.decision` | required       | The model that matches subjects and assesses assertions, written as `provider/model`.                                                                                                           |
| `agent`           | none           | The agent preset or custom command for preludes and `traits check --review`. It never edits files.                                                                                              |
| `elicitation`     | `"auto"`       | How explicit answers are collected. `auto` uses MCP forms when supported; `client` always asks through the agent.                                                                               |
| `threshold`       | `[0.45, 0.55]` | The cutoffs for applicability and conformance. Scores from the lower cutoff up to but excluding the upper are uncertain. Equal cutoffs disable this.                                            |
| `concurrency`     | `8`            | How many files are checked at once.                                                                                                                                                             |
| `format`          | none           | The formatter for the files Traits writes. See [formatting](#formatting).                                                                                                                       |
| `include`         | all Git files  | Globs that narrow which files are checked, such as `packages/core/**`. Trait discovery ignores it.                                                                                              |
| `exclude`         | `[]`           | Globs for files and directories that are never checked. They win over `include` and say nothing about which traits apply.                                                                       |
| `oversized`       | `[]`           | Globs for files that are checked even when they hold more than 256 KiB. See [oversized files](filters-and-placement.md#oversized-files).                                                        |
| `disable`         | `[]`           | Globs for trait files, and directories of them, that are not applied. They win over the rulings in `traits-lock.json`. See [turning a trait off](filters-and-placement.md#turning-a-trait-off). |

By default Traits checks the files Git tracks or would track, outside
submodules. Globs are relative to the repository root.

## Formatting

Traits never writes `traits.json`. Rulings on traits from outside the project
are kept beside it in `traits-lock.json`, which `traits acquired` and your
agent's review write; see [sharing](sharing.md). Traits rewrites that file when
it saves a ruling, and writes two-space JSON. If your formatter lays the file
out differently, name it in `format` and Traits writes the formatter's output
instead:

```json
{
  "format": {
    "command": "prettier",
    "args": ["--stdin-filepath", "{path}"]
  }
}
```

The command runs from the repository root, receives the file's text on standard
input and prints the formatted file to standard output. A formatter reading
standard input cannot see which file it is formatting, so most need the name to
pick a parser: a standalone `{path}` argument becomes the path of the file being
written, relative to the repository root. If it exits with an error or prints
something that is not a JSON object, the ruling is not saved and the file is
left as it was.

## Models

The provider is `openai`, `openrouter` or `cloudflare`. Give Traits the
provider's credentials in the environment or a `.env` file, as
[Install](install.md) describes.

| Provider     | Variables                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------- |
| `openai`     | `OPENAI_API_KEY`                                                                          |
| `openrouter` | `OPENROUTER_API_KEY`                                                                      |
| `cloudflare` | `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, optionally `CLOUDFLARE_AI_GATEWAY_ID` |

## Agent

Traits starts an agent for [preludes](preludes.md) and for
[`traits check --review`](fixing.md#with-the-cli). Neither edits files: fixing
code and revising traits is the work of your own agent, through the
[MCP server](mcp.md). `agent` is one of three forms.

A preset name: `opencode`, `claude` or `codex`. Each runs its harness without
the means to edit files.

```json
{ "agent": "claude" }
```

A preset with additions. The `args` go after the preset's first arguments and
before the ones it has to end with. Traits does not interpret them, so this is
how you set a model or anything else the agent's own configuration does not
already decide:

```json
{
  "agent": {
    "preset": "opencode",
    "args": ["--model", "openrouter/<model>"],
    "timeout": "10 minutes"
  }
}
```

A custom command, for any other harness:

```json
{
  "agent": {
    "command": "codex",
    "args": ["exec", "--sandbox", "read-only", "-"],
    "timeout": "10 minutes"
  }
}
```

Traits runs the command from the project root. The prompt goes to standard input
unless a standalone `{prompt}` argument takes its place. The agent writes its
answer to stdout and diagnostics to stderr. Use a trusted command, and make sure
a custom command's arguments really keep it from editing files.

Agent usage is billed by the agent's own provider, separately from the decision
model [allowance](allowance.md).
