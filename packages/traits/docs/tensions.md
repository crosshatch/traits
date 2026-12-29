---
title: Tensions
description: Find traits that duplicate, contradict or overlap one another.
section: Writing traits
order: 6
---

# Finding tensions between traits

A tension arises when two traits duplicate, contradict or overlap one another in
a way that warrants revising one or both. Two traits can apply to the same code
without creating a tension if they govern different aspects of it.

```sh
traits tensions
```

Traits compares every trait with every other and asks the decision model how
each pair relates:

| Relation        | Meaning                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| `duplicate`     | Both traits require the same practice of the same subjects.               |
| `contradiction` | Some subject falls under both traits and cannot satisfy both.             |
| `overlap`       | One trait partly repeats, narrows or extends the other on the same point. |

Tensions that share a trait are reported as one group. A proposed tension with
probability at or below 50% is shown as uncertain. These pairs do not cause a
failing exit code. The command exits with 1 when open tensions remain and 2 when
a comparison could not finish.

Answers are saved in `traits.sqlite`, each kept by the decision model, the
comparison criteria and the digests of the two traits' `path`, `content`,
`subject`, `assertion` and `purpose`. The first run asks about every pair, which
grows with the square of the number of traits. A later run asks only about the
pairs holding a trait whose wording changed. Comparisons count against the
allowance.

`traits check` makes the same comparison before it reads any file, from the same
allowance, and reuses the saved answers. It does not check a trait that
contradicts another, since no file can satisfy both: it reports the pair and
exits with 1 until the contradiction is resolved or the pair is dismissed. If
the allowance runs out during comparison, the check stops. After raising the
allowance, rerun the command. Traits reuses completed comparisons saved in
SQLite and asks only about remaining pairs. If the model leaves pairs
unanswered, the check retains known contradictions, checks other files and exits
with 2. MCP reports the number of unanswered pairs in
`report.incompleteComparisons`, even when no files match.

## Resolving tensions

The command only reports. To resolve tensions, ask your agent, connected to the
[Traits MCP server](mcp.md). It reads each group and proposes changes for your
approval: merging duplicates, separating overlapping scopes, and settling a
contradiction only where the repository shows which trait holds. Approved
changes are written through [`evolve`](adopting.md), which also records the
pairs you decide can stay as they are, each with its reason.

Use `traits tensions --verbose` to inspect dismissed pairs. Changing either
claim, the decision model or the comparison criteria makes the pair eligible
again.

[`proposeTraits`](adopting.md#proposing) makes the same comparison for each
trait a proposed change would write.
