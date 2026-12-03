# Traits

**Reusable preferences for your AI agent.**

[![npm](https://img.shields.io/npm/v/traits?style=flat-square&color=6D5BD0&label=traits)](https://www.npmjs.com/package/traits)
[![license](https://img.shields.io/badge/license-Apache%202.0-6D5BD0?style=flat-square)](https://github.com/crosshatch/traits/blob/main/LICENSE)
[![discord](https://img.shields.io/badge/discord-join-6D5BD0?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/CSXCRUKjh9)

Traits turns feedback into preferences your agent can use across tasks and
sessions. Each trait is a Markdown file in `.agents/traits/<name>.md`:

```markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: >
  Pass compatible functions directly instead of wrapping them in forwarding
  arrows.
purpose: Expose callback behavior without redundant wrappers.
---
```

Your agent proposes traits, asks you to approve changes, and checks its work
against them through MCP. The files live in your project, so you can edit,
review, and share them with your team.

## Get started

Paste this into your agent inside your project:

```text
Set up Traits using https://github.com/crosshatch/traits/blob/main/SETUP.md.
Follow this project's conventions, ask me to choose providers and models, and
preserve existing configuration.
```

## Check results

`check_traits` returns `{ traits, files, instructions }`, grouped by file for
coordinated repairs. `instructions` reminds the agent to capture reusable
guidance from the task as traits. Each referenced trait definition appears once.
Each file includes its path, full-snapshot SHA-256 revision, and source chunks;
each chunk contains its text once and findings that reference trait names.
Classifications and probabilities are preserved. Chunk start lines are not exact
violation locations.

No findings returns empty `traits` and `files` for the checked selection.

## Upgrading

Traits files now use `subject`, `assertion`, `purpose`, and an optional Markdown
body. Files written in the older format fail to parse until they are migrated:

| Older field                        | Now                   |
| ---------------------------------- | --------------------- |
| `requirement`                      | `assertion`           |
| `applicability`                    | appended to `subject` |
| Markdown body (formerly `context`) | unchanged             |

```sh
npx traits migrate --dry-run   # preview
npx traits migrate             # rewrite files; safe to rerun
npx traits sync-skill          # refresh installed skill copies
```

`migrate` leaves current files alone and skips, with a reason, any file it
cannot map faithfully, such as a merged subject over 500 characters. Review the
wording of merged subjects, then restart your agent's MCP server.

The first start after an upgrade installs your project's dependencies before the
server answers, which can take longer than your agent's startup timeout. Run
your package manager's install once beforehand, or raise the timeout.

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
