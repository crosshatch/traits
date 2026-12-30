---
title: Environment
description: The environment variables and files Traits reads.
section: Reference
order: 5
---

# Environment

## Variables

| Variable                                                                                    | Effect                                                                                  |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                                                                            | Credentials for the `openai` provider.                                                  |
| `OPENROUTER_API_KEY`                                                                        | Credentials for the `openrouter` provider.                                              |
| `CLOUDFLARE_ACCOUNT_ID`                                                                     | The account for the `cloudflare` provider, with `CLOUDFLARE_API_TOKEN`.                 |
| `CLOUDFLARE_API_TOKEN`                                                                      | Credentials for the `cloudflare` provider.                                              |
| `CLOUDFLARE_AI_GATEWAY_ID`                                                                  | Optionally, the AI Gateway to send `cloudflare` requests through.                       |
| `TRAITS_DATABASE_DIR`                                                                       | The directory that holds `traits.sqlite`, instead of the main working tree's root.      |
| `CI`                                                                                        | Disables prompts and interactive progress output. `false` keeps them.                   |
| `TEAMCITY_VERSION`, `TF_BUILD`, `CODEBUILD_BUILD_ID`, `bamboo_planKey`, `GO_PIPELINE_LABEL` | Set by CI services that do not set `CI`, and count as `CI` when it is not set.          |
| `TERM`                                                                                      | `dumb` turns off interactive progress output.                                           |
| `DO_NOT_TRACK`                                                                              | Turns telemetry off, whatever is saved.                                                 |
| `TRAITS_TELEMETRY_DEBUG`                                                                    | Prints telemetry instead of sending it.                                                 |
| `CLAUDE_CODE_REMOTE`, `E2B_SANDBOX`, `MODAL_SANDBOX_ID`, `IS_SANDBOX`                       | Set by cloud sandboxes, and only used to name the sandbox in [telemetry](telemetry.md). |
| `TRAITS_SESSION_ID`                                                                         | Set by Traits for the agents it starts, which marks their MCP sessions as child agents. |

## `.env`

Traits reads provider credentials from a `.env` file at the project root when
there is one. A variable already set in the environment wins. `--dotenv <file>`
names another file, looked for from the current directory, then the workspace
root, then the root of the repository's main worktree. Keep `.env` out of Git,
and out of the check targets; see [install](install.md#a-new-project).

The MCP server reads the environment once, when it starts, so restart it after
changing credentials.

## Files

| File               | Where                                   | What it holds                                                                                   |
| ------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `traits.json`      | The repository root                     | The project's [configuration](configuration.md). Commit it.                                     |
| Trait files        | Collections                             | The [traits](traits.md). Commit them.                                                           |
| `traits.sqlite`    | The main working tree's root            | [The local database](local-database.md): saved decisions, settings and locks. Ignore it in Git. |
| Telemetry settings | Your platform's configuration directory | Whether [telemetry](telemetry.md) is on, and an anonymous ID.                                   |
| Update check       | Your platform's cache directory         | The latest release seen on npm, refreshed at most once a day.                                   |
