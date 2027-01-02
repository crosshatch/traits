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
- On both installation and upgrade, follow
  [Editing trait files](#editing-trait-files) to configure Git and the editors
  the project uses.
- Check which files the project's formatters, linters, pre-commit hooks and CI
  jobs process. If a tool would unintentionally reformat or lint trait files,
  exclude `**/*.trait` in that tool's configuration. For example, append
  `"**/*.trait"` to `fmt.ignorePatterns` in a Vite+ project's `vite.config.ts`.
  Preserve existing patterns and any checks specifically for traits. Keep trait
  files visible to Git and Traits. Do not add this pattern to `.gitignore` or to
  `exclude` or `disable` in `traits.json`.
- Finish by telling the user to restart the MCP server, since it reads its
  command and its credentials only when it starts. Report any setup errors or
  warnings from the server’s startup instructions.

## Editing trait files

Add the following rule to the repository root's `.gitattributes`, creating the
file if needed. Merge it with existing rules, preserving line endings and other
attributes. Skip it if equivalent settings already apply. Each shared trait
repository needs its own rule.

```gitattributes
*.trait text diff=markdown linguist-language=Markdown
```

Run `git check-attr text diff linguist-language -- example.trait` at the root.
Expect `set`, `markdown` and `Markdown`, respectively. Commit the rule with the
project so GitHub can use it.

A [trait file](https://traits.sh/docs/trait-format) is Markdown with YAML
frontmatter. Check the project's existing editor settings and merge the matching
association below, keeping other mappings. If the project has no shared
settings, offer the relevant snippet to the user. Leave personal settings alone
unless asked to change them.

**VS Code and compatible editors** (`.vscode/settings.json`)

```json
{
  "files.associations": { "*.trait": "markdown" }
}
```

**Zed** (`.zed/settings.json`)

```json
{
  "file_types": { "Markdown": ["trait"] }
}
```

**Neovim** (`init.lua`)

```lua
vim.filetype.add({ extension = { trait = "markdown" } })
```

**JetBrains IDEs** — Open Settings → Editor → File Types, select Markdown and
add `*.trait` to its file name patterns.

These associations can also activate Markdown formatters and linters. Check
format-on-save and automatic fixes. If they rewrite trait files, exclude
`*.trait` files in the relevant extension's settings while keeping those
features enabled for ordinary Markdown.

## A new project

1. Install Traits in the project, which has to be a Git repository. It needs
   Node.js 26 or later and Git 2.36 or later.

   ```sh
   npm install --save-dev traits
   ```

   Check the installed version with the project's package manager, for example
   `pnpm exec traits --version`. These instructions require Traits 0.7 or later.
   If the installed version is older, stop and tell the user before changing the
   project's configuration.

   By default, pnpm 12 skips releases less than 24 hours old. If pnpm skipped
   the release, tell the user to retry after that window with
   `pnpm add -D traits@latest` and check the version again. A regular update can
   leave the project on 0.6.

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
   optional. For `traits check --review`, set `agent` in `traits.json` to an
   installed preset such as `"claude"` or `"codex"`, or configure a custom
   command. The agent only reads: it never edits files. Agent usage is billed
   separately from the decision model.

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

4. Add the server to the harness, as shown for each one below, and restart it.

## Coming from an earlier release

Earlier releases were configured by a `traits.ts` module, kept traits with
`requirement` and `applicability` in their frontmatter, and were started with
`traits` alone. None of that is read any more, and nothing is checked until the
first four steps are done.

1. Update the `traits` package to the latest release. It needs Node.js 26 or
   later. Check the installed version as in step 1 of
   [A new project](#a-new-project).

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
   | `excludeGitignored`                          | Nothing. Files that `.gitignore` ignores are always left out.                    |
   | `decisionConcurrency`, `fileReadConcurrency` | Nothing. `concurrency` counts files checked at once, so leave it at its default. |
   | `layerLanguageModel`                         | Nothing. Ask the user whether to set `agent`, which the schema describes.        |

   The provider has to be `openai`, `openrouter` or `cloudflare`. When the
   decision model was built from any other, ask the user which model to use
   instead. The credentials are read from the variables in the table of
   [A new project](#a-new-project), from the same `.env` file as before.

   Then offer to remove `traits.ts`, and any dependency that only it imported,
   such as an `@effect/ai-*` provider package. The package no longer exports
   anything to import, so type checking fails for as long as the file is there.

4. Rename each trait from `.md` to `.trait`, keeping ordinary Markdown files
   such as READMEs unchanged. Traits finds `.trait` files at any depth. Update
   references in configuration, scripts and metatraits, replacing the old
   discovery glob `**/*traits/*.md` with `**/*.trait`. Update shared collections
   to a revision that uses `.trait` and review changed definitions with
   `traits acquired status`. Run `traits list traits` to verify discovery.

   For traits that still use the earlier frontmatter fields:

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

Traits 0.7 starts a new database at the root of the main checkout. It leaves the
database from 0.6 and earlier in its old location.

When a release changes the tables, Traits upgrades the database itself the next
time it opens it. SQLite's `user_version` holds the number of migrations the
file has had. An upgrade that fails leaves the database as it was.

If Traits refuses the database, repair it yourself with the steps below. Ask the
user first only when the repair costs them something: a
[reset](#reset-the-assessment-store), or a change that loses saved decisions,
dismissals or settings.

Before it upgrades a database that holds decisions, Traits saves a copy of it
outside the repository, and keeps only the copy from the last upgrade. A failed
migration's error gives the copy's path. It is in the `before-upgrade` directory
of Traits' data directory, with a short directory label and a hash of the full
database path: `~/.local/share/traits/before-upgrade` on Linux, or under
`$XDG_DATA_HOME` when that is set,
`~/Library/Application Support/traits/before-upgrade` on macOS and
`%APPDATA%\traits\before-upgrade` on Windows.

Before any repair, stop the Traits CLI and MCP servers in all worktrees and save
a verified SQLite `.backup` of the file outside the repository, beside that copy
and not in place of it. Make the repair on a copy of the database. Once the copy
passes the checks below and holds as many models, assessments, segments and
comparisons as the file it came from, with every dismissal, put it in the
database's place.

If decisions or dismissals are missing after an upgrade that reported no error,
the copy from before it still holds them. Tell the user, and bring the missing
rows over from the copy instead of replacing the database with it, so that
decisions made since the upgrade are kept.

The migrations are in `node_modules/traits/Database/migrations.json`, in the
order Traits applies them. Each has a `step`, with its `name` and the
`statements` it runs, and its `definitions`: the `sql` of every table, index,
view and trigger in `sqlite_schema` once it has run. A `user_version` of 2 means
the first two have run.

Set `user_version` only as the last step of migrations you applied by hand, in
the same transaction, and never just to clear an error. Traits can check that
the tables match the version, but not that a migration's changes to the data
were made.

- **Newer version.** Update Traits and leave the database in place. An earlier
  release cannot open it. If the user wants to stay on that release, ask them
  whether to [reset](#reset-the-assessment-store).
- **Failed migration.** The error names the migration and gives SQLite's reason.
  Apply every migration after the file's `user_version` by hand. Run
  `PRAGMA foreign_keys = OFF` and `PRAGMA legacy_alter_table = OFF` before
  opening a transaction, since rebuilding a table with foreign keys on deletes
  the rows that refer to it. In one transaction, run each migration's
  `statements`, changing only what the failure calls for, such as a row that
  breaks a new constraint. Before committing, confirm that the schema equals the
  last migration's `definitions`, that `PRAGMA integrity_check` and
  `PRAGMA foreign_key_check` report nothing wrong and that no table lost rows,
  then set `user_version` to the number of migrations.
- **Unexpected schema at a known version.** The error shows the expected
  definitions and those of the file. Change the tables to match the expected
  ones and keep their rows. Check `PRAGMA integrity_check` and
  `PRAGMA foreign_key_check` before committing. Leave `user_version` as it is.
- **No version.** A file with tables and a `user_version` of 0 comes from a
  preview build of 0.7. If its schema equals the first migration's `definitions`
  exactly, set `user_version` to 1. Otherwise bring it to those definitions as
  for a failed migration.

If a repair does not work, restore your backup, or the copy Traits saved, and
ask the user whether to [reset](#reset-the-assessment-store).

### Reset the assessment store

1. Stop Traits CLI and MCP processes in all worktrees. A reset clears local
   assessments and dismissals, and in the main checkout it also turns Traits
   back on if it was off. Reassessment can incur model costs.
2. With the user's approval, move the affected `traits.sqlite` and its SQLite
   sidecars (if present) to a backup directory outside the repository. Check the
   main checkout first, then each linked worktree. Keep the trait files and
   `traits.json` in place.
3. If the GitHub Action restores decisions saved in the old format, change its
   `cache-key` input to a fresh value.
4. Restart Traits in the main checkout first. It creates a fresh database. Then
   restart linked worktrees.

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

## Grok Build (formerly Cursor)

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
checks ask no model and cannot verify provider access or agent authentication.
Restart after changing the server environment or repairing a broken database.

CLI and MCP checks repeat these checks before asking the model.
`traits check --review` requires a configured agent. An unavailable optional
agent or unignored database files produce warnings. CLI setup errors exit with
code 3.

To check file selection without checking, run `npx traits list files` or
`npx traits list traits`. Both use project configuration and Git discovery.
Neither requires a database or provider credentials. Every command except
`--help` and `--version` runs inside a Git checkout.

## Run a check

Ask your agent to check the project against its traits. It calls the server's
`check` tool. Cached checks cost nothing. Traits does not cap what the decision
model spends, so set a spending limit with the model's provider.

Asking the agent to turn Traits off has it call `disable`: every tool but
`enable` is hidden across worktrees and server restarts. Traits remembers the
choice in the main checkout's `traits.sqlite`.

Ask your agent for trait checking to turn it back on. It calls `enable`.

- **The agent has no `check` tool.** If `enable` is listed, ask for trait
  checking. Refresh the tool list or reconnect if your client still shows the
  old list. If no Traits tools appear, check the harness's server logs.
- **The agent reports that Traits cannot check files.** Check the reported
  configuration or credential error. Restart the server after changing `.env`.
- **Forms fail or disappear.** Remove `"elicitation": "form"` from `traits.json`
  to have the agent ask about trait adoption directly, as it does by default.
  With `"form"`, the agent asks only when forms are unsupported, and an explicit
  decline or cancellation ends the request.
- **The agent says a later release of Traits is out.** Update the package, then
  restart the server. Checks keep working in the meantime.
