---
title: Install
description: Set up Traits in a project, by hand or through your agent.
section: Get started
order: 2
---

# Install

Traits reaches your agent as an MCP server, which the agent's harness starts
with `traits mcp`. Setting it up takes a package, a `traits.json`, credentials
for a decision model and one entry in your harness's configuration.

:::Callout{tone="tip" title="Let your agent do it"}
Your coding agent can do all of this for you, and migrate a project from an
earlier release. Ask it to set up Traits with `https://traits.sh/SETUP.md`, or
with `node_modules/traits/SETUP.md` once the package is installed.
:::

The rest of this page walks through setting it up by hand.

## A new project

1. Install Traits in the project, which has to be a Git repository. It needs
   Node.js 26 or later and Git 2.36 or later.

   ```sh
   npm install --save-dev traits
   ```

2. Create `traits.json` at the root of the repository, naming the model that
   checks the files as `provider/model`. The provider is `openai`, `openrouter`
   or `cloudflare`.

   ```json
   {
     "$schema": "./node_modules/traits/traits.schema.json",
     "models": {
       "decision": "openai/<model>"
     }
   }
   ```

   The schema that `$schema` names describes every other setting, all of them
   optional. For [preludes](preludes.md) or `traits check --review`, set `agent`
   in `traits.json` to an installed preset such as `"claude"` or `"codex"`, or
   configure a custom command. The agent only reads: it never edits files. Agent
   usage is billed separately from the decision model.

3. Give Traits the credentials of that provider.

   | Provider     | Variables                                       |
   | ------------ | ----------------------------------------------- |
   | `openai`     | `OPENAI_API_KEY`                                |
   | `openrouter` | `OPENROUTER_API_KEY`                            |
   | `cloudflare` | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` |

   Put them in a `.env` file at the root of the repository, and keep that file
   out of version control. A harness rarely starts the server with your shell's
   environment, so the file is the dependable place. Traits looks for `.env` in
   the directory it is started from, then the root of the repository, then the
   root of the main worktree. A variable already set in the environment takes
   precedence. To read another file, add `--dotenv <file>` to the command.
   Custom filenames follow normal discovery rules. Add the file to `.gitignore`.
   If Git already tracks it, add its workspace-relative path to `exclude` in
   `traits.json`. Exclude any hard links separately.

4. Add `.env`, `/traits.sqlite` and `/traits.sqlite-*` to the root `.gitignore`.
   `traits.sqlite` holds the [local database](local-database.md).

5. Add the server to the harness, as shown for each one below, and restart it.

## The command

Every harness below runs the same command, from the root of the project:

```sh
npx traits mcp
```

With another package manager, use its equivalent in each example, such as
`pnpm exec traits mcp`.

The examples add the server to the project's configuration, which you can commit
so that everyone working on the project gets it. Each harness also has a
configuration of your own, for all your projects, noted where it differs.

## Your harness

Pick the harness your agent runs in.

::::Tabs

:::Tab{label="Claude Code"}

```sh
claude mcp add --scope project traits -- npx traits mcp
```

This writes `.mcp.json` at the root of the project:

```json
{
  "mcpServers": {
    "traits": {
      "type": "stdio",
      "command": "npx",
      "args": ["traits", "mcp"]
    }
  }
}
```

Claude Code asks you to approve a server from `.mcp.json` the first time you
start it in the project. For yourself alone, leave out `--scope project`.

:::

:::Tab{label="Codex"}

```sh
codex mcp add traits -- npx traits mcp
```

This writes your own configuration, `~/.codex/config.toml`. To share the server
with the project, put the same table in `.codex/config.toml` at its root, which
Codex reads only once you have trusted the project:

```toml
[mcp_servers.traits]
command = "npx"
args = ["traits", "mcp"]
```

:::

:::Tab{label="Grok Build (formerly Cursor)"}

Create `.cursor/mcp.json` at the root of the project, or add the server to
`~/.cursor/mcp.json` for yourself alone:

```json
{
  "mcpServers": {
    "traits": {
      "command": "npx",
      "args": ["traits", "mcp"]
    }
  }
}
```

Grok Build kept these paths from Cursor. The desktop app and the `grok` terminal
interface both read them, so one file serves both. Check that the server is
listed with `grok inspect`, with `cursor-agent mcp list` in the older Cursor
CLI, or on the desktop app's Customize page.

If you only use the terminal interface, you can run
`grok mcp add --scope project traits -- npx traits mcp` instead. This writes
`.grok/config.toml`, which takes precedence over `.cursor/mcp.json` there.

:::

:::Tab{label="OpenCode"}

```sh
opencode mcp add traits -- npx traits mcp
```

This writes `opencode.json` at the root of the project:

```json
{
  "mcp": {
    "servers": {
      "traits": {
        "type": "local",
        "command": ["npx", "traits", "mcp"]
      }
    }
  }
}
```

For yourself alone, add `--global`.

:::

:::Tab{label="GitHub Copilot CLI"}

```sh
copilot mcp add traits -- npx traits mcp
```

This writes your own configuration, `~/.copilot/mcp-config.json`. To share the
server with the project, create `.mcp.json` or `.github/mcp.json` at its root:

```json
{
  "mcpServers": {
    "traits": {
      "type": "local",
      "command": "npx",
      "args": ["traits", "mcp"],
      "tools": ["*"]
    }
  }
}
```

Copilot loads a project's servers once you have trusted its folder. It reads the
same `.mcp.json` as Claude Code, so one file serves both.

:::

:::Tab{label="T3 Code"}

T3 Code keeps its own list of MCP servers and gives them to whichever harness a
thread runs, so one entry covers all of them. Ask the agent in a thread of the
project to add an MCP server named `traits` for that project, with the command
`npx` and the arguments `traits mcp`, or add it in T3 Code's settings. The entry
is kept on your machine, not in the repository. Start a new thread if a running
one does not show the server.

A harness that T3 Code starts also reads its own configuration, so a server you
added to the project for that harness works there too.
:::

::::

## Check that it works

Restart the harness and look at the Traits server's startup instructions, which
report anything about the setup that has to be fixed. To see what Traits finds
without checking anything, run:

```sh
npx traits list traits   # the trait files it found
npx traits list files    # the files it would check
```

Neither needs credentials or a database.

## Run a check

Ask your agent to check the project against its traits. It calls the server's
`check` tool. The first check that needs the decision model asks how much it may
spend in any seven days, in USD, and saves the answer for later sessions. See
[cost](cost.md).

To start from a codebase you trust without paying to check all of it, run
`npx traits baseline` first; see
[saved decisions](local-database.md#taking-the-existing-codebase-as-the-baseline).

If something does not work, see [troubleshooting](troubleshooting.md). Next,
walk through [your first trait](first-trait.md).
