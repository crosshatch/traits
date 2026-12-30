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

Traits 0.7 starts a new database at the root of the main checkout. It leaves
the database from 0.6 and earlier in its old location. Starting with 0.7,
Traits records each upgrade in SQLite's `user_version`. Before upgrading a
versioned database, it saves `traits.sqlite-before-<migration>` beside it,
adding a number if that name is taken.

If Traits refuses the database, stop the CLI and MCP servers in all worktrees.
Keep the file and save a verified SQLite `.backup` outside the repository
before making any repairs. Never set `user_version` by hand. That can skip
changes to the data even when the tables look right.

- **Newer version.** Update Traits and leave the database in place.
- **Unexpected schema at a known version.** Restore a matching backup or
  repair the differences shown in the error. Keep the saved decisions and
  settings. Check `PRAGMA integrity_check` and `PRAGMA foreign_key_check`
  before committing repairs. If unsure, ask the user how to proceed.
- **Unversioned preview.** Traits cannot upgrade this file automatically.
  Before a [reset](#reset-the-assessment-store), check whether
  `settings.disabled` was set or the old `allowances.nanodollars` was zero.
  In either case, use the MCP `disable` tool immediately after restart and
  before any check. Tell the user that Traits no longer caps spending and
  that disabling MCP tools leaves the CLI available.

### Reset the assessment store

1. Stop Traits CLI and MCP processes in all worktrees. A reset clears local
   assessments and dismissals, and in the main checkout it also turns Traits
   back on if it was off. Reassessment can incur model costs.
2. With the user's approval, move the affected `traits.sqlite` and its SQLite
   sidecars (if present) to a backup directory outside the repository. Check the
   main checkout first, then each linked worktree. Keep `traits.journal`, the
   trait files and `traits.json` in place.
3. If the GitHub Action restores decisions saved in the old format, change its
   `cache-key` input to a fresh value.
4. Restart Traits in the main checkout first. It creates a fresh database.
   Then restart linked worktrees.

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
checks ask no model and cannot verify provider access or agent
authentication. Restart after changing the server environment or repairing a
broken database.

CLI and MCP checks repeat these checks before asking the model. Preludes
and `traits check --review` require a configured agent. An unavailable optional
agent or unignored database files produce warnings. CLI setup errors exit with
code 3.

To check file selection without checking, run `npx traits list files` or
`npx traits list traits`. Both use project configuration and Git discovery.
Neither requires a database or provider credentials. Every command except `--help` and `--version` runs inside a Git
checkout.

## Run a check

Ask your agent to check the project against its traits. It calls the server's
`check` tool. Cached checks cost nothing. Traits does not cap what the decision
model spends, so set a spending limit with the model's provider.

Asking the agent to turn Traits off has it call `disable`: every tool but
`enable` is hidden across worktrees and server restarts. Traits remembers the
choice in the main checkout's `traits.sqlite`.

Ask your agent for trait checking to turn it back on. It calls `enable`.

- **The agent has no `check` tool.** If `enable` is listed, ask for trait
  checking. Refresh the tool list or reconnect if your
  client still shows the old list. If no Traits tools appear, check the
  harness's server logs.
- **The agent reports that Traits cannot check files.** Check the reported
  configuration or credential error. Restart the server after changing `.env`.
- **Forms fail or disappear.** Remove `"elicitation": "form"` from `traits.json`
  to have the agent ask about trait adoption directly, as it does by default.
  With `"form"`, the agent asks only when forms are unsupported, and an explicit
  decline or cancellation ends the request.
- **The agent says a later release of Traits is out.** Update the package, then
  restart the server. Checks keep working in the meantime.
