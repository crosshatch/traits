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

`check_traits` takes the files to check and the task's `userMessages`. It
returns `{ traits, files, captureCandidates, instructions }`, grouped by file
for coordinated repairs. `captureCandidates` are draft traits for reusable
guidance the server found in `userMessages`, including preferences stated in
passing. Candidates that refine a stored trait name it in `existingTrait`.
`instructions` tells the agent to call `derive_trait` for each candidate, so
capture doesn't depend on the agent remembering to review the conversation. Each
referenced trait definition appears once. Each file includes its path,
full-snapshot SHA-256 revision, and source chunks; each chunk contains its text
once and findings that reference trait names. Classifications and probabilities
are preserved. Chunk start lines are not exact violation locations.

No findings returns empty `traits` and `files` for the checked selection.

## Capture hooks

An agent can finish a turn without calling Traits at all. The OpenCode plugin
(`traits/opencode`) and the Claude Code `Stop` hook
(`traits hook claude-code-stop`) cover that case: when a turn ends without a
`derive_trait` call, they draft capture candidates from the turn's user messages
and, if there are any, send the agent back with them. Each turn gets at most one
follow-up, and nothing is sent when nothing is drafted. Drafting uses one
language-model request per turn. See
[SETUP.md](https://github.com/crosshatch/traits/blob/main/SETUP.md) to install
them. `traits capture` exposes the same drafting for other agents.

## Upgrading

Traits files now use `subject`, `assertion`, `purpose`, and an optional Markdown
body. Files written in the older format fail to parse until they are rewritten.
There is no migration command: on the first failed tool call the server returns
a `TraitParseError` with the installed format as JSON Schema, and your agent
offers to rewrite the failing files, with your consent, preserving each trait's
meaning. Review the resulting diff before committing.

```sh
npx traits sync-skill          # refresh installed skill copies
```

After updating the package, restart your agent's MCP server.

The first start after an upgrade installs your project's dependencies before the
server answers, which can take longer than your agent's startup timeout. Run
your package manager's install once beforehand, or raise the timeout.

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
