# Setting up Traits

These are instructions for a coding agent to set up Traits in a project or to
migrate a project from an earlier release. Point your agent at
`node_modules/traits/SETUP.md` or `https://traits.sh/SETUP.md` and ask it to set
up or upgrade Traits. To set it up yourself, follow
[Install](https://traits.sh/docs/install).

## Instructions for the agent

When you are the one following this page:

- Work at the root of the Git repository, with the project's own package manager
  and its conventions for where dependencies go.
- Follow [A new project](#a-new-project) for a first installation. For any
  existing installation, including projects with `traits.json`, follow
  [Coming from an earlier release](#coming-from-an-earlier-release).
- Ask the user for whatever you cannot determine, such as which model to use.
  Never ask for the value of a credential, print one, or commit one: say which
  variables are needed and where they go.
- Keep what is already configured, and ask before you replace or delete
  anything.
- Add `.env`, `/traits.sqlite` and `/traits.sqlite-*` to the root `.gitignore`.
  Traits always skips files named `.env`, `traits.sqlite` or `traits.sqlite-*`
  during discovery, whether or not Git ignores them. Ignore any custom
  `--dotenv` file in the repository too.
- Finish by telling the user to restart the MCP server, since it reads its
  command and its credentials only when it starts. Report any setup errors or
  warnings from the server’s startup instructions.
- Tell the user too that Traits reports anonymous [telemetry](docs/telemetry.md)
  by default, and that `npx traits telemetry disable` or `DO_NOT_TRACK=1` turns
  it off. Leave that choice to them.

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
   optional. For [preludes](docs/preludes.md) or `traits check --review`, set `agent`
   in `traits.json` to an installed preset such as `"claude"` or `"codex"`, or
   configure a custom command. The agent only reads: it never edits files. Agent
   usage is billed separately from the decision model allowance.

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
   If Git already tracks it, add its
   workspace-relative path to `exclude` in `traits.json`.
   Exclude any hard links separately.

4. Add the server to the harness, as shown for each one below, and restart it.

## Coming from an earlier release

Earlier releases were configured by a `traits.ts` module, kept traits with
`requirement` and `applicability` in their frontmatter, and were started with
`traits` alone. None of that is read any more, and nothing is checked until the
first four steps are done.

1. Update the `traits` package to the latest release. It needs Node.js 26 or
   later.

   If the project patches the installed version, such as through
   `patchedDependencies` in pnpm, the patch does not carry over, and pnpm stops
   the install while it is still registered. Show the user what it changes, and
   remove the patch and its registration once they agree.

2. Change the command that starts the server. Wherever a harness's configuration
   runs `traits` without a subcommand, such as `npx -y traits`, make it
   `traits mcp`, as shown for each harness below. The server does not start
   without the subcommand.

3. Write `traits.json` at the root of the repository from what `traits.ts` sets.
   Read `traits.ts` as text, without running it.

   | In `traits.ts`                               | In `traits.json`                                                                 |
   | -------------------------------------------- | -------------------------------------------------------------------------------- |
   | `layerDecisionModel`                         | `models.decision`, as `provider/model`                                           |
   | `excludes`                                   | `exclude`, with any absolute path made relative to the root of the repository    |
   | `excludeGitignored`                          | Nothing. Files that `.gitignore` ignores are always left out.                   |
   | `decisionConcurrency`, `fileReadConcurrency` | Nothing. `concurrency` counts files checked at once, so leave it at its default. |
   | `layerLanguageModel`                         | Nothing. Ask the user whether to set `agent`, which the schema describes.        |

   The provider has to be `openai`, `openrouter` or `cloudflare`. When the
   decision model was built from any other, ask the user which model to use
   instead. The credentials are read from the variables in the table of
   [A new project](#a-new-project), from the same `.env` file as before.

   Then offer to remove `traits.ts`, and any dependency that only it imported,
   such as an `@effect/ai-*` provider package. The package no longer exports
   anything to import, so type checking fails for as long as the file is there.

4. Rewrite the frontmatter of every trait. The files can stay where they are, in
   `.agents/traits`.

   - Rename `requirement` to `assertion`.
   - Remove `applicability`. Where it names file types or locations, express it
     as `path`, one glob or a list of globs relative to the root of the
     repository. Work any other condition it states into `subject` or
     `assertion`.
   - Keep `name`, `subject`, `purpose` and the body as they are.

   ```diff
    ---
    name: catch-tags-for-tagged-errors
    purpose: Keep tagged-error recovery consistent.
    subject: Tagged-error recovery in Effect programs.
   -requirement: Always prefer Effect.catchTags over Effect.catchTag.
   -applicability: "File types or languages: text/typescript, text/tsx."
   +assertion: Always prefer Effect.catchTags over Effect.catchTag.
   +path: "**/*.{ts,tsx}"
    ---
   ```

   Do not change what a trait asks for, and ask the user wherever a rewrite
   would. This is the step to review before committing, since it touches what
   the traits say.

5. Offer to remove what is left over, and remove it once the user agrees:

   - `traits.ts`, if it is still there.
   - A retired `traits.state` file or `state.lock` assessment snapshot.
   - `.agents/traits/traits.sqlite`, any `traits.sqlite-*` file beside it, and
     the lines of `.agents/traits/.gitignore` that name them.
   - The `.agents/traits/.mcp-lock` directory, once no earlier release of the
     server is running.
   - A copy of the `traits` skill, such as `.agents/skills/traits` or
     `.claude/skills/traits`. It tells an agent to call `derive_trait` and
     `check_traits`, which no longer exist.

6. Restart the server. It creates a new `traits.sqlite` at the root of the
   repository, and the first check asks the decision model about every file, so
   tell the user before running it. `traits baseline` takes the codebase as it
   stands in its place.

### Check the local databases

A project coming from an earlier release has no database to migrate: the new one
is created when the server restarts. This section is for a `traits.sqlite` that
Traits refuses or cannot open.

Stop Traits CLI and MCP processes in all worktrees. Check the main checkout
first, then each linked worktree. Skip missing or empty `traits.sqlite` files.

When Traits refuses a store whose schema differs from the current one, its error
names the file and shows the current schema, the schema of the file and the
statements that would reconcile them. Save a verified SQLite `.backup` outside
the repository, then follow the error: run `PRAGMA foreign_keys = OFF` before
opening a transaction, make the changes in one transaction, and before
committing check `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Keep
the rows of `models`, `assessments` and `segments`, which hold past checks. If
the schema is unfamiliar, stop and ask the user, or
[reset the assessment store](#reset-the-assessment-store).

### Reset the assessment store

1. Stop Traits CLI and MCP processes in all worktrees. Record the shared
   allowance before resetting the main checkout. A reset clears local
   assessments and dismissals, and in the main checkout it also clears the
   allowance and usage history. Reassessment can incur model costs.
2. With the user's approval, move the affected `traits.sqlite` and its SQLite
   sidecars (if present) to a backup directory outside the repository. Check the
   main checkout first, then each linked worktree. Keep `traits.journal`, the
   trait files and `traits.json` in place.
3. If the GitHub Action restores decisions saved in the old format, change its
   `cache-key` input to a fresh value.
4. Restart Traits in the main checkout first. It creates a fresh database. Set
   the shared allowance again when asked, then restart linked worktrees.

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

Restart the MCP server and check its startup instructions for errors or
warnings. Traits checks configuration, credential presence, database access and
required columns, Git ignore rules, trait files and agent capabilities. Setup
checks use no allowance and cannot verify provider access or agent
authentication. Restart after changing the server environment or repairing a
broken database.

CLI and MCP checks repeat these checks before asking for funding. Preludes
and `traits check --review` require a configured agent. An unavailable optional
agent or unignored database files produce warnings. CLI setup errors exit with
code 3.

To check file selection without checking, run `npx traits list files` or
`npx traits list traits`. Both use project configuration and Git discovery.
Neither requires a database or provider credentials. Allowance commands open the
database. Every command except `--help` and `--version` runs inside a Git
checkout.

## Run a check

Ask your agent to check the project against its traits. It calls the server's
`check` tool. Cached checks need no allowance. If the checkout has no allowance
yet, the first prelude or model request fails and tells the agent to ask how
much the decision model may spend in USD in any seven days. The agent saves your
answer with `setAllowance` for later sessions. If the week's allowance runs out,
the check returns what it could decide and says the rest is incomplete. Give the
agent a higher amount to continue.

Answering `0`, or declining, turns Traits off: every tool but `setAllowance` is
hidden across worktrees and server restarts. Traits remembers the choice in the
main checkout's `traits.sqlite`. Usage is preserved.

Ask your agent for trait checking to turn it back on. It asks for a weekly
amount and calls `setAllowance`. You can also run
`npx traits allowance set --usd 2.50` with your preferred limit.

- **The agent has no `check` tool.** If `setAllowance` is listed, ask for trait
  checking and give a weekly amount. Refresh the tool list or reconnect if your
  client still shows the old list. If no Traits tools appear, check the
  harness's server logs.
- **The agent reports that Traits cannot check files.** Check the reported
  configuration or credential error. Restart the server after changing `.env`.
- **Traits refuses to spend under the limit.** The `openai` and `cloudflare`
  providers report no prices, so a dollar limit cannot cap them. Ask the user
  whether to continue without a limit, and if they agree run
  `npx traits allowance set --usd -1`. Otherwise set `models.decision` to an
  `openrouter` model. Never infer consent from an ordinary request for trait
  checking.
- **Forms fail or disappear.** Remove `"elicitation": "form"` from `traits.json`
  to have the agent ask about trait adoption directly, as it does by default.
  With `"form"`, the agent asks only when forms are unsupported, and an explicit
  decline or cancellation ends the request.
- **The agent says a later release of Traits is out.** Update the package, then
  restart the server. Checks keep working in the meantime.
