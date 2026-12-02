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

A trait can also name a `prelude`: steps for an agent to carry out before the
trait is checked, such as reading other files. See
[Preludes](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/preludes.md).

## Generated files

`traits run` does not check files that Git marks as generated. Nobody edits
these files by hand, and a large one can be too big to send to the model. Mark
generated code in `.gitattributes` with `linguist-generated=true`, the attribute
that GitHub uses:

```gitattributes
api/client/** linguist-generated=true
```

Mark the output of code generators this way, for example OpenAPI clients from
`@openapi-qraft/cli` or `openapi-typescript`, GraphQL Code Generator output, and
the Prisma client. `traits run --dry` tells you how many files it skips as
generated.

## Upgrading from traits 0.5

Trait files written for traits 0.5 and earlier use `requirement` and
`applicability`. Run `traits migrate` to rewrite them in the current format. It
changes no wording: `requirement` becomes `assertion`, and `applicability` is
added to the end of the assertion. Add `--dry` to see what would change first.

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
