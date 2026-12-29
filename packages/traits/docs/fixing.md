---
title: Settling findings
description: Fix what violates a trait, and dismiss false positives.
section: Checking
order: 3
---

# Settling findings

Every suspicion is settled one of two ways: the code is fixed, or the finding is
dismissed as a false positive, with evidence. Your agent does both through MCP
as it works. The CLI never edits code: it can only have an agent review
suspicions for false positives.

A suspicion is a lead, not a verdict. The decision model writes no explanation,
so whoever settles a finding reads the code against the trait and decides.

## Through MCP

After a check, your agent reads each suspicion with the guidance of the trait it
violates, fixes the code, and calls `check` again. For a finding it verifies is
a false positive, it calls `dismiss` once with every such finding the latest
`check` marked `metadata.dismissible: true`, giving each its own evidence. This
makes no model call.

```json
{
  "dismissals": [
    { "id": 2, "reason": "This literal is encoded test input." },
    {
      "id": 5,
      "reason": "The caller validates the path before passing it here."
    }
  ]
}
```

The response lists accepted IDs and pairs each rejected ID with its reason.
Valid entries still apply when others are rejected.

```json
{ "accepted": [5], "rejected": [{ "id": 2, "reason": "Stale" }] }
```

- `Stale` means the ID is unknown, expired or no longer matches a current
  suspicion. Check again and review the latest findings.
- `Duplicate` means the same ID appeared more than once. Submit it once.
- `NotDismissible` means the finding cannot be dismissed. Skip it.
- `Unreadable` means the file could not be read. Resolve file access before
  checking again.

Every suspicion receives a unique ID within the MCP session. Each ID expires
when its dismissal is accepted or the next check succeeds. A failed check leaves
the previous IDs available. A rejected ID can be retried after correcting the
problem, as long as the file and trait still match the original finding.

### Files changed since the check

A dismissal never covers a file edited after the check, so `dismiss` and
`reflect` add a `warning` when the latest check no longer describes the
workspace:

- It names the files the check read that have since changed or gone, the traits
  whose criteria changed, and files added since.
- After a check narrowed with `files` or `traits`, it says the check covered
  only part of the project. The narrowed check's own reply says the same, and
  `inspect` shows the patterns in `snapshot.narrowed`.

The warning ends with the next full check. Before the first check of a session
there is nothing to compare with, so none is given.

A suspicion from a [metatrait](metatraits.md) is found in a trait file. Your
agent fixes it by proposing a revision of that trait for your approval.

## With the CLI

`traits check` reports findings and stops. It never edits your code or your
traits. To have an agent fix what a check finds, ask your own agent, connected
to the [Traits MCP server](mcp.md): it calls `check`, fixes the code, dismisses
false positives and checks again, as described [above](#through-mcp).

With an [agent configured](configuration.md#agent), the CLI can take one step
further without editing anything, which suits CI:

```sh
traits check --review
```

`--review` has the agent read each suspicion against the code and the trait, and
applies the dismissals it gives. It prints the agent's summary to stderr, which
shows why a suspicion was kept. The presets run the agent without the means to
edit files; a custom command must enforce that itself.

The agent receives the report grouped by file. Every suspicion gets a
`metadata.id`, numbered from 1 across the review. Only suspicions from completed
assessments without preludes have `metadata.dismissible: true`. Review skips the
agent when there is nothing eligible.

While the agent runs, Traits shows a spinner and the elapsed time on stderr, and
prints each line the agent writes to its stderr, marked with `│`:

```text
Agent (opencode) started
│ → Read packages/traits/Review/Findings.ts
│ → Grep "Effect.fn"
Agent finished
```

Traits removes color codes and blank lines and changes nothing else. What
appears depends on the agent: OpenCode writes its tool calls to stderr, and a
custom command shows whatever it logs there. CI, redirected stderr and
`--verbose` show separate start and finish lines instead of the spinner.
Redirecting stdout saves the report without any of these messages.

### How Traits reads the agent's dismissals

The agent should give each dismissal its own line, starting with the finding ID
and a false-positive verdict, followed by concrete evidence on the same line, at
most 2,000 characters:

```text
#2 is a false positive because this literal is encoded test input.
```

Traits sends the agent's stdout and the original findings to the decision model,
which picks, for each finding, the line that explicitly dismisses it, or none.
It accounts for retractions, and tells a reference to a related finding apart
from a second verdict on one line. Traits requires a probability above 50%,
rejects a line chosen twice, and keeps a finding open when its chosen line
starts with another finding's ID.

Extraction shares the check allowance and may batch large reports. If the
allowance runs out or the answer is invalid, Traits saves no new dismissals and
reports the run incomplete.

A dismissal applies only to the file version the agent reviewed, so a file
edited during the review keeps its suspicions.

## What a dismissal covers

A dismissal passes its whole segment, the whole file when it has no location,
and keeps the original scores. Dismiss a finding only after confirming that
nothing in its location violates the trait. See
[segments](how-checks-work.md#segments).

A dismissal is saved with the decision in `traits.sqlite` and lasts exactly as
long as that decision: while the file's path and content, the trait's criteria
and the decision model stay the same. An edit anywhere in the file ends it.
Changing the trait's filters keeps it, and renaming or moving the trait file
ends it. A changed threshold keeps it while the segment would still be a
suspicion.

Traits with preludes are never saved, so their findings cannot be dismissed. A
dismissal stays listed on later runs while it applies, and counts as a pass.
