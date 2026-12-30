---
title: Introduction
description: What Traits is, and how its pieces fit together.
section: Get started
order: 1
---

# Introduction

Coding agents forget. A correction you make today, such as "pass the function
directly instead of wrapping it", is gone by the next session, and you make it
again. Traits keeps those corrections. Each one becomes a **trait**: a short
Markdown file in your repository that names what it applies to, what must hold
of it, and why.

```markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: Pass compatible functions directly instead of wrapping them.
purpose: Expose callback behavior without redundant wrappers.
---
```

Traits then checks your code against your traits, so the agent finds out when
its work drifts from what you asked for, and so do you.

## The loop

Traits runs as an MCP server inside your agent's harness, such as Claude Code,
Codex or Grok Build (formerly Cursor), and as a CLI. Together they make a loop:

1. **Reflect.** When you give feedback, the agent asks Traits whether it states
   a lasting preference. Routine messages pass through. See
   [Learning from feedback](reflect.md).
2. **Propose.** If it does, the agent drafts a trait, or a change to an existing
   one, and asks you to approve it. Nothing is saved without your approval. See
   [Approving traits](adopting.md).
3. **Check.** After each change, the agent checks the files against the traits.
   A decision model judges each part of each file against each trait that
   applies to it. See [How a check works](how-checks-work.md).
4. **Fix.** The agent fixes what the check found, or dismisses a finding with
   evidence when it is a false positive. See [Settling findings](fixing.md).
5. **Refine.** When the model is unsure whether a trait applies, the trait's
   wording is usually the problem, and the agent can sharpen it. See
   [Sharpening traits](refining.md).

## Who does what

Everything that changes your code or your traits is done by your own agent,
through the MCP server: it fixes findings, proposes and revises traits with your
approval, and resolves tensions.

The CLI checks and reports. It records rulings, such as dismissals from
`traits check --review` and which acquired traits are enabled, but it never
changes code or trait files. The agents Traits starts itself, for
[preludes](preludes.md) and `--review`, only read.

## One database behind every integration

Traits reaches you in several ways: the MCP server in each agent session, the
CLI, the agents Traits starts itself and the GitHub Action. On one machine they
all work from the same file, `traits.sqlite`, at the root of the repository. It
is where every decision is saved, where decisions made elsewhere, such as in CI,
are loaded, and how separate processes keep out of each other's way. Nothing
runs in the background, and a decision paid for in one place is reused in all of
them. See [the local database](local-database.md).

## What Traits is not

Traits is not a linter. A linter's rule is code and its answer is certain. A
trait is prose, judged by a model, and its answer is a probability. That is what
lets a trait say things no rule can, such as "keep small errors beside the
operations that produce them", and it is why Traits reports uncertain findings
instead of pretending to be sure. When a practice can be checked by code, a lint
rule is the better tool.

## What it costs

Checks ask a decision model you choose, through OpenAI, OpenRouter or
Cloudflare, and you pay that provider. Traits saves every decision in
[the local database](local-database.md), keyed by the file's content and the
trait's wording, so an unchanged file is not asked about again, apart from
traits that gather fresh context each time. Traits does not cap the spending:
set a limit with your model provider. See [Cost](cost.md).

## Where to go next

- [Install](install.md) Traits in a project, or hand the setup to your agent.
- Walk through [your first trait](first-trait.md).
- Learn [what a trait is](traits.md).
