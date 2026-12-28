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
narrowed by `include` and `exclude`. See [filters](filters-and-placement.md).

**Child session.** An MCP session opened by an agent Traits started itself,
which cannot reflect, propose or evolve. See [Traits in your agent](mcp.md).

**Collection.** A directory whose name ends in `traits`, whose Markdown files
are traits. See
[filters and placement](filters-and-placement.md#where-trait-files-live).

**Conformance.** The probability that a trait's assertion holds, given that its
subject is present.

**Decision model.** The model, set as `models.decision` in `traits.json`, that
answers every question a check asks.

**Disabled trait.** A shared trait the project reviewed and turned down,
recorded under `inheritance` with `n` so it is not asked about again. See
[sharing traits](sharing.md#the-states-of-a-shared-trait).

**Dismissal.** A record, with evidence, that a suspicion is a false positive. It
lasts while the file, the trait's criteria and the model are unchanged. See
[settling findings](fixing.md).

**Enabled trait.** A shared trait the project reviewed and accepted, recorded
under `inheritance` with `y` and checked against while its definition is
unchanged. See [sharing traits](sharing.md#the-states-of-a-shared-trait).

**Evolution.** One change to traits: the files it replaces, their replacements
and a reason. See [approving traits](adopting.md).

**Hydration.** Adding decisions made elsewhere to the local database, with
`traits pull`, `traits baseline` or the GitHub Action's snapshot. See
[the local database](local-database.md).

**Incomplete check.** A file and trait the check could not finish, retried on
the next run.

**Inheritance.** How a project settles which shared traits to check against: a
review that gives each a ruling, enabled or disabled, saved under `inheritance`
in `traits.json` with a digest of the definition. See
[sharing traits](sharing.md).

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

**Pending trait.** A shared trait with no ruling, or whose definition has
changed since its ruling. It is not checked against until reviewed. See
[sharing traits](sharing.md#the-states-of-a-shared-trait).

**Prelude.** Instructions for an agent to gather context before a trait is
checked. See [preludes](preludes.md).

**Purpose.** Why a trait's practice matters. It informs the assertion and adds
no obligations.

**Reflection.** Screening each of your messages for a practice worth keeping.
See [learning from feedback](reflect.md).

**Segment.** The part of a file one question is about: the whole file, up to
about 4,000 tokens, or a run of its units. See
[segments](how-checks-work.md#segments).

**Shared trait.** A trait in a place Git does not list for the project, such as
a submodule or a package in `node_modules`. See [sharing traits](sharing.md).

**Subject.** The kind of thing a trait governs.

**Suspicion.** A finding that something in a segment may violate a trait, to be
settled: fixed or dismissed as a false positive.

**Tension.** Two traits that duplicate, contradict or overlap each other. See
[tensions](tensions.md).

**Threshold.** The pair of cutoffs that turn probabilities into verdicts,
`[0.45, 0.55]` by default.

**Trait.** One practice your project keeps, as a Markdown file. See
[What is a trait?](traits.md).

**Unreadable trait.** A shared trait with a ruling whose file no longer parses,
or is missing along with the place it came from, as when a submodule has not
been fetched. See [sharing traits](sharing.md#the-states-of-a-shared-trait).

**Uncertain finding.** A score between the cutoffs, a reason to refine a trait's
wording. See [sharpening traits](refining.md).
