---
title: Environment
description: The environment variables and files Traits reads.
section: Reference
order: 5
---

# Environment

## Variables

| Variable                   | Effect                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`           | Credentials for the `openai` provider.                                                  |
| `OPENROUTER_API_KEY`       | Credentials for the `openrouter` provider.                                              |
| `CLOUDFLARE_ACCOUNT_ID`    | The account for the `cloudflare` provider, with `CLOUDFLARE_API_TOKEN`.                 |
| `CLOUDFLARE_API_TOKEN`     | Credentials for the `cloudflare` provider.                                              |
| `CLOUDFLARE_AI_GATEWAY_ID` | Optionally, the AI Gateway to send `cloudflare` requests through.                       |
| `TRAITS_DATABASE_DIR`      | The directory that holds `traits.sqlite`, instead of the main working tree's root.      |
| `CI`                       | Disables prompts, so a first check needs `--allowance`, and plain progress output.      |
| `TERM`                     | `dumb` turns off interactive progress output.                                           |
| `DO_NOT_TRACK`             | Turns telemetry off, whatever is saved.                                                 |
| `TRAITS_TELEMETRY_DEBUG`   | Prints telemetry instead of sending it.                                                 |
| `TRAITS_SESSION_ID`        | Set by Traits for the agents it starts, which marks their MCP sessions as child agents. |

## `.env`

Traits reads provider credentials from a `.env` file at the project root when
there is one. A variable already set in the environment wins. `--dotenv <file>`
names another file, looked for from the current directory, then the workspace
root, then the root of the repository's main worktree. Keep `.env` out of Git,
and out of the check targets; see [install](install.md#a-new-project).

The MCP server reads the environment once, when it starts, so restart it after
changing credentials.

## Files

| File               | Where                                   | What it holds                                                                                                  |
| ------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `traits.json`      | The repository root                     | The project's [configuration](configuration.md). Commit it.                                                    |
| Trait files        | Collections and `*.trait.md` files      | The [traits](traits.md). Commit them.                                                                          |
| `traits.journal`   | The repository root                     | The [journal](cli.md#traits-journal), when it is on. Commit it.                                                |
| `traits.sqlite`    | The main working tree's root            | [The local database](local-database.md): saved decisions, the allowance, settings and locks. Ignore it in Git. |
| Telemetry settings | Your platform's configuration directory | Whether [telemetry](telemetry.md) is on, and an anonymous ID.                                                  |
| Update check       | Your platform's cache directory         | The latest release seen on npm, refreshed at most once a day.                                                  |
