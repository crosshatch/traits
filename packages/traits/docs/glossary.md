---
title: Glossary
description: The terms these docs use, each in a sentence or two.
section: Reference
order: 7
---

# Glossary

**Allowance.** The weekly limit, in US dollars, on decision model spending,
shared across worktrees. See [cost](allowance.md).

**Applicability.** The probability that a trait's subject is present in a
segment. See
[how checks work](how-checks-work.md#from-probabilities-to-verdicts).

**Assertion.** What must hold of each subject. A trait without one only guides.
See [What is a trait?](traits.md).

**Baseline.** A record that each file, as it stands, passes every trait that
applies to it, taken without asking the model. See
[saved decisions](local-database.md#taking-the-existing-codebase-as-the-baseline).

**Check target.** A file a check may assess: tracked or trackable by Git,
narrowed by `include` and `exclude`. See [scope](scope.md).

**Child session.** An MCP session opened by an agent Traits started itself,
which cannot reflect, propose or evolve. See [Traits in your agent](mcp.md).

**Collection.** A directory whose name ends in `traits`, whose Markdown files
are traits. See [scope and placement](scope.md#where-trait-files-live).

**Conformance.** The probability that a trait's assertion holds, given that its
subject is present.

**Decision model.** The model, set as `models.decision` in `traits.json`, that
answers every question a check asks.

**Dismissal.** A record, with evidence, that a suspicion is a false positive. It
lasts while the file, the trait's criteria and the model are unchanged. See
[fixing findings](fixing.md).

**Evolution.** One change to traits: the files it replaces, their replacements
and a reason. See [approving traits](adopting.md).

**Hydration.** Adding decisions made elsewhere to the local database, with
`traits pull`, `traits baseline` or the GitHub Action's snapshot. See
[the local database](local-database.md).

**Incomplete check.** A file and trait the check could not finish, retried on
the next run.

**Journal.** `traits.journal`, the committed history of every version of every
trait and why it changed. See [the journal](cli.md#traits-journal).

**Local database.** `traits.sqlite`, the one file where every Traits process in
a repository saves decisions, loads decisions made elsewhere and coordinates
with the others. See [the local database](local-database.md).

**Metatrait.** A trait whose `path` matches trait files, so it checks traits.
See [metatraits](metatraits.md).

**Pause.** The state Traits enters when you decline a funding prompt, which
hides `check` and `reflect` until you resume. See
[pausing and resuming](mcp.md#pausing-and-resuming).

**Prelude.** Instructions for an agent to gather context before a trait is
checked. See [preludes](preludes.md).

**Purpose.** Why a trait's practice matters. It informs the assertion and adds
no obligations.

**Reflection.** Screening each of your messages for a practice worth keeping.
See [learning from feedback](reflect.md).

**Segment.** The part of a file one question is about: the whole file, up to
about 4,000 tokens, or a run of its units. See
[segments](how-checks-work.md#segments).

**Subject.** The kind of thing a trait governs.

**Suspicion.** A finding that something in a segment may violate a trait, to be
fixed or dismissed.

**Tension.** Two traits that duplicate, contradict or overlap each other. See
[tensions](tensions.md).

**Threshold.** The pair of cutoffs that turn probabilities into verdicts,
`[0.45, 0.55]` by default.

**Trait.** One practice your project keeps, as a Markdown file. See
[What is a trait?](traits.md).

**Uncertain finding.** A score between the cutoffs, a reason to refine a trait's
wording. See [sharpening traits](refining.md).
