# Traits

**Define the pattern, not the instance.**

[![npm](https://img.shields.io/npm/v/traits?style=flat-square&color=6D5BD0&label=traits)](https://www.npmjs.com/package/traits)
[![license](https://img.shields.io/badge/license-Apache%202.0-6D5BD0?style=flat-square)](https://github.com/crosshatch/traits/blob/main/LICENSE)
[![discord](https://img.shields.io/badge/discord-join-6D5BD0?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/CSXCRUKjh9)

Traits turns your feedback into traits your agent keeps, checks every change
against, and sharpens as it goes. For example, save this trait in
`std.traits/direct-callbacks.trait`.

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

## Install

Traits needs Node.js 26 or later and Git 2.36 or later, in a Git repository.

```sh
npm install --save-dev traits
```

Then ask your coding agent to follow
[SETUP.md](https://github.com/crosshatch/traits/blob/main/packages/traits/SETUP.md),
which ships in `node_modules/traits/SETUP.md`, to create `traits.json`, provide
credentials and add the `traits mcp` server to your harness. The same file
migrates a project from an earlier release. To do it yourself, follow
[Install](https://traits.sh/docs/install).

## Documentation

The docs are at [traits.sh/docs](https://traits.sh/docs). Each page is also
available as Markdown for agents, indexed at
[traits.sh/llms.txt](https://traits.sh/llms.txt), and ships with the package in
`node_modules/traits/docs`.

- [Introduction](https://traits.sh/docs/introduction)
- [Install](https://traits.sh/docs/install)
- [What is a trait?](https://traits.sh/docs/traits)
- [Trait format and tooling](https://traits.sh/docs/trait-format)
- [Learning from feedback](https://traits.sh/docs/reflect)
- [How checks work](https://traits.sh/docs/how-checks-work)
- [GitHub Action](https://traits.sh/docs/github-action)
- [CLI](https://traits.sh/docs/cli)

## Telemetry

Traits reports anonymous usage, and nothing of your project. Turn it off with
`traits telemetry disable` or `DO_NOT_TRACK=1`. See
[what is reported](https://traits.sh/docs/telemetry).

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
