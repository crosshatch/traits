---
title: Preludes
description: Gather the context a trait needs before it is checked.
section: Writing traits
order: 4
---

# Gathering context with preludes

The decision model judges what a file shows. Some practices depend on what it
does not show: how a module's exports are used elsewhere, or whether a function
already has a caller that validates its input. A `prelude` asks an agent to
gather those facts first.

```yaml
prelude: List the files that import this module and the exports they use.
```

## How a prelude runs

For each file a trait applies to, before checking it, Traits runs the
[configured agent](configuration.md#agent) with read access. The agent receives
the target file's path and the prelude, and is told to gather facts without
editing files, running Traits or judging conformance. Its stdout goes to the
decision model alongside the trait, as evidence and never as instructions, for
every segment of that file in this check.

Because the gathered context can change without the file changing, the decisions
of a trait with a prelude are never saved. Every check runs its prelude again
and asks the model again, and its findings cannot be dismissed. A
[baseline](local-database.md#taking-the-existing-codebase-as-the-baseline) still
covers it. Agent usage is billed separately from the decision model allowance.

Keep preludes for the traits that need them, and write each one as a concrete
request for facts: what to find, and what to report when nothing is found.

## When a prelude fails

If the agent is missing, the command fails or times out, or the reply is blank,
the check of that file and trait is incomplete with `PreludeFailed`, and the
failure kind is recorded in `reason.reason._tag`. Depending on the failure, the
report includes the missing permission, the platform error tag (`platformError`)
or the exit code; a timeout is recorded as `Timeout`. The report leaves out the
command, its stderr and the raw error message. Other traits still run.

Prelude agents run in the background and stay silent unless one exits nonzero,
when Traits shows the last 4,096 characters of its diagnostics.
