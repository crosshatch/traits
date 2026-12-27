---
title: The journal
description: Record every version of every trait, and why it changed.
section: Coherence
order: 2
---

# Journal

The journal is experimental. It may change or be removed in any release, and
every `traits journal` command says so when it runs.

Traits can record each change made through `evolve` or `--fix-uncertain` in
`traits.journal`. The journal is off until you turn it on:

```sh
traits journal enable    # start recording
traits journal status    # say whether it is on
traits journal disable   # stop recording and delete traits.journal
```

The setting is saved in the main working tree's `traits.sqlite`, so the
worktrees of a repository share it and each clone opts in separately.
`traits journal disable` deletes `traits.journal` from the current checkout
after asking for confirmation. Pass `--yes` to confirm where there is no prompt
to answer. Only what was committed can be recovered, from Git.

Commit `traits.journal` with the changed Markdown. The journal stores each
version of a trait file with its original Markdown. Each evolution records the
input and output paths and content digests, a reason, a UTC timestamp and, when
available, the Git commit checked out at the time.

If you split a trait and recombine the pieces before committing, the journal
keeps both decisions and the intermediate definitions. History remains readable
after rebasing or squash merging, even if the original commits are gone. Direct
Markdown edits do not create journal entries.

Each record is a JSON object with a `_tag` of `Version` or `Evolution`, followed
by a blank line. When resolving a Git conflict, keep the complete records from
both branches, each still followed by its blank line. Order is immaterial and
duplicate records are safe. Traits verifies the digests and checks that each
referenced definition is available. Review the journal before sharing it because
it retains earlier wording, including deleted traits.
