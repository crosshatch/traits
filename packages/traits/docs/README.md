# Traits

**Reusable preferences for your AI agent.**

[![npm](https://img.shields.io/npm/v/traits?style=flat-square&color=6D5BD0&label=traits)](https://www.npmjs.com/package/traits)
[![license](https://img.shields.io/badge/license-Apache%202.0-6D5BD0?style=flat-square)](https://github.com/crosshatch/traits/blob/main/LICENSE)
[![discord](https://img.shields.io/badge/discord-join-6D5BD0?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/CSXCRUKjh9)

Traits turns feedback into preferences your agent can use across tasks and
sessions. Each trait is a Markdown file in `traits/<name>.md`:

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

Your agent proposes traits, asks you to approve each one, and checks its work
against them through MCP. The files live in your project, so you can edit,
review, and share them with your team.

When a check needs context from other files, add a
[prelude](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/preludes.md)
to the trait.

After an evaluation, you can
[review violations and dispute false positives](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/disputes.md)
through the CLI or MCP.

## Editing traits through MCP

Use `evolve` to change several traits in one operation. Give the existing names
in `before`, complete replacement definitions in `after`, and a `reason`.

```json
{
  "before": ["direct-callbacks"],
  "after": [
    {
      "name": "direct-callbacks",
      "purpose": "Expose callback behavior without redundant wrappers.",
      "subject": "Callbacks with compatible arguments.",
      "assertion": "Pass the function directly when the wrapper only forwards its arguments."
    }
  ],
  "reason": "Limit the rule to wrappers that preserve the argument list."
}
```

An empty `before` creates traits. An empty `after` removes them. Retained names
keep their paths. New names go beside the first input, or in a root-level
`<name>.trait.md` file for creation. The response lists both sets of paths.

Commit `traits.journal` with the changed Markdown. The journal stores each
distinct trait definition once, including its Markdown body. Each evolution
records the input and output names and content digests, a reason, a UTC
timestamp and, when available, the Git commit checked out at the time.

If you split a trait and recombine the pieces before committing, the journal
keeps both decisions and the intermediate definitions. History remains readable
after rebasing or squash merging, even if the original commits are gone.
Direct Markdown edits do not create journal entries.

Each JSON line has a `_tag` of `Version` or `Evolution`. When resolving a Git conflict,
keep the complete records from both branches. Order is immaterial and duplicate
records are safe. Traits verifies the digests and checks that each referenced
definition is available. Review the journal before sharing it because it
retains earlier wording, including deleted traits.

## Telemetry

Traits reports anonymous usage, and nothing of your project. Turn it off with
`traits telemetry disable` or `DO_NOT_TRACK=1`. See
[what is reported](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/telemetry.md).

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
