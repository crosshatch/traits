---
title: Your first trait
description: One piece of feedback, from a review comment to a checked trait.
section: Get started
order: 3
---

# Your first trait

This walkthrough follows one piece of feedback through the whole loop. It
assumes Traits is [installed](install.md) and your agent lists its tools.

## 1. Give feedback

Ask your agent for a change, and react to what it writes the way you would in a
review. Say it wrote:

```ts
const names = users.map((user) => formatName(user))
```

and you reply:

> Don't wrap functions in arrows that only forward their arguments. Pass
> `formatName` directly.

## 2. The agent reflects

Before answering, the agent calls `reflect` with a summary of what you said. The
decision model judges it a practice worth keeping, not a one-off request, and
Traits returns the existing traits it may relate to, along with instructions for
drafting. See [learning from feedback](reflect.md).

## 3. You approve a trait

The agent drafts one trait from the conversation and proposes it:

```markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: >
  Pass compatible functions directly instead of wrapping them in arrows that
  only forward their arguments.
purpose: Expose callback behavior without redundant wrappers.
---
```

Traits compares it with your other traits for duplicates and contradictions,
then asks you whether to adopt it, in `traits/` as the agent proposed. You
approve, and the agent writes `traits/direct-callbacks.md`. Nothing is written
until you approve. See [approving traits](adopting.md).

You can edit the file afterwards like any other, and commit it so your team and
CI share it.

## 4. Every change is checked

From now on, after each change the agent calls `check`. The first check that
needs the decision model asks you for a weekly allowance, such as $2. Traits
asks, excerpt by excerpt, whether each file has callbacks and whether they are
passed directly. A file elsewhere that does the same thing comes back as a
suspicion:

```text
  src/report.ts
    suspicion  14:1–16:3  traits/direct-callbacks.md
```

See [how checks work](how-checks-work.md).

## 5. The agent fixes it

The agent reads the suspicion with the trait's guidance, edits `src/report.ts`,
and checks again. Had the finding been a false positive, say a wrapper that
drops an argument on purpose, it would dismiss it with that evidence instead.
See [settling findings](fixing.md).

Every decision is saved. The next check asks only about files and traits that
changed, so you pay for each decision once.

## 6. The trait sharpens

Some excerpts leave the model unsure, such as a method passed as `this.format`,
which may need its binding. Those come back as uncertain findings, not
suspicions. The agent proposes clearer wording, perhaps adding that exception to
the assertion, and you approve it like any other change. See
[sharpening traits](refining.md).

## Next

- Read [what a trait is](traits.md) and
  [writing good traits](writing-traits.md).
- Check pull requests in CI with the [GitHub Action](github-action.md).
- Learn what checks cost in [cost](allowance.md).
