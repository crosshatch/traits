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
violates, fixes the code, and calls `check` again. For the findings it verifies
are false positives, it calls `dismiss` with each finding's ID and its own
evidence. This makes no model call.

A dismissal answers the latest check. Finding IDs expire when the next check
succeeds, and a dismissal never covers a file edited after the check. When files
or traits have changed since the latest check, or that check was narrowed to
some files or traits, Traits warns the agent until the next full check.

A suspicion from a [metatrait](metatraits.md) is found in a trait file. Your
agent fixes it by proposing a revision of that trait for your approval.

## With the CLI

`traits check` reports findings and stops. To have an agent fix what a check
finds, ask your own agent, connected to the [Traits MCP server](mcp.md).

With an [agent configured](configuration.md#agent), the CLI can take one step
further without editing anything, which suits CI:

```sh
traits check --review
```

`--review` has the agent read each suspicion against the code and the trait, and
applies the dismissals it gives. It prints the agent's summary to stderr, which
shows why a suspicion was kept. The presets run the agent without the means to
edit files; a custom command must enforce that itself.

### How Traits reads the agent's dismissals

The agent gives each dismissal its own line, starting with the finding ID and a
false-positive verdict, followed by concrete evidence:

```text
#2 is a false positive because this literal is encoded test input.
```

Traits passes the agent's output to the decision model, which picks, for each
finding, the line that explicitly dismisses it, or none. Anything else stays a
suspicion. If the model's answer is invalid, no dismissals are saved and the run
is reported incomplete.

A dismissal applies only to the file version the agent reviewed, so a file
edited during the review keeps its suspicions.

## What a dismissal covers

A dismissal passes its whole segment, the whole file when it has no location,
and keeps the original scores. Dismiss a finding only after confirming that
nothing in its location violates the trait. See
[segments](how-checks-work.md#segments).

A dismissal lasts exactly as long as the decision it was made on: while the
file's path and content, the trait's criteria and the decision model stay the
same. An edit anywhere in the file ends it. Changing the trait's filters keeps
it, and renaming or moving the trait file ends it. A changed threshold keeps it
while the segment would still be a suspicion.

A dismissal stays listed on later runs while it applies, and counts as a pass.
