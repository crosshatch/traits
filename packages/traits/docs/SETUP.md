# Setup

Traits reaches your agent as an MCP server, which the agent's harness starts
with `traits mcp`. This page covers what the server needs, and how to add it to
each harness.

## Before you add the server

1. Install Traits in your project, which has to be a Git repository. It needs
   Node.js 26 or later.

   ```sh
   npm install --save-dev traits
   ```

2. Create `traits.json` at the root of the repository, naming the model that
   checks your files as `provider/model`. The provider is `openai`, `openrouter`
   or `cloudflare`.

   ```json
   {
     "$schema": "./node_modules/traits/traits.schema.json",
     "models": {
       "decision": "openai/<model>"
     }
   }
   ```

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

You can skip steps 2 and 3 and let your agent do them: when the setup is
incomplete, the server tells the agent what is missing and how to fix it.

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

## Claude Code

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

## Codex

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

## Cursor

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

Check that the server is listed and enabled with `cursor-agent mcp list`, or in
Cursor's MCP settings.

## OpenCode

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

## Grok

```sh
grok mcp add --scope project traits -- npx traits mcp
```

This writes `.grok/config.toml` at the root of the project:

```toml
[mcp_servers.traits]
command = "npx"
args = ["traits", "mcp"]
enabled = true
```

For yourself alone, leave out `--scope project`, which writes
`~/.grok/config.toml`.

## GitHub Copilot CLI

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

## T3 Code

T3 Code keeps its own list of MCP servers and gives them to whichever harness a
thread runs, so one entry covers all of them. Ask the agent in a thread of the
project to add an MCP server named `traits` for that project, with the command
`npx` and the arguments `traits mcp`, or add it in T3 Code's settings. The entry
is kept on your machine, not in the repository. Start a new thread if a running
one does not show the server.

A harness that T3 Code starts also reads its own configuration, so a server you
added to the project for that harness works there too.

## Check that it works

Ask your agent to evaluate the project's traits. It calls the server's
`evaluate` tool, and on the first call of a session you are asked for a budget
in US dollars. Nothing is checked until you approve one.

- **The agent has no `evaluate` tool.** The harness did not start the server.
  Look at its list of MCP servers for an error, and run `npx traits mcp` in the
  project yourself: it should wait for input without printing anything.
- **The agent reports that Traits cannot run.** The message says what to fix:
  `traits.json`, the credentials, or the state file. A change to `.env` takes
  effect when the server is restarted.
- **"No budget was approved for this session."** You declined the budget, or the
  harness cannot show the question. The server asks through MCP elicitation,
  which the harness has to support.
- **The agent says a later release of Traits is out.** Update the package, then
  restart the server. Checks keep working in the meantime.
