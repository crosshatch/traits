---
title: Glossary
description: The terms these docs use, each in a sentence or two.
section: Reference
order: 7
---

# Glossary

**Acquired trait.** A trait in a place Git does not list for the project, such
as a submodule or a package in `node_modules`. It is checked against only once a
review gives it a ruling, enabled or disabled, saved in `traits-lock.json` with
a digest of the definition. See [sharing traits](sharing.md).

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

**Collection.** A directory whose name ends in `traits`, whose Markdown files
are traits. See
[filters and placement](filters-and-placement.md#where-trait-files-live).

**Conformance.** The probability that a trait's assertion holds, given that its
subject is present.

**Decision model.** The model, set as `models.decision` in `traits.json`, that
answers every question a check asks.

**Dismissal.** A record, with evidence, that a suspicion is a false positive. It
lasts while the file, the trait's criteria and the model are unchanged. See
[settling findings](fixing.md).

**Incomplete check.** A file and trait the check could not finish, retried on
the next run.

**Metatrait.** A trait whose `path` matches trait files, so it checks traits.
See [metatraits](metatraits.md).

**Purpose.** Why a trait's practice matters. It informs the assertion and adds
no obligations.

**Reflection.** Screening each of your messages for a practice worth keeping.
See [learning from feedback](reflect.md).

**Segment.** The part of a file one question is about: the whole file, up to
about 4,000 tokens, or a run of its units. See
[segments](how-checks-work.md#segments).

**Subject.** The kind of thing a trait governs.

**Suspicion.** A finding that something in a segment may violate a trait, to be
settled: fixed or dismissed as a false positive.

**Tension.** Two traits that duplicate, contradict or overlap each other. See
[tensions](tensions.md).

**Threshold.** The pair of cutoffs that turn probabilities into verdicts,
`[0.45, 0.55]` by default.

**Trait.** One practice your project keeps, as a Markdown file. See
[What is a trait?](traits.md).

**Uncertain finding.** A score between the cutoffs, a reason to refine a trait's
wording. See [sharpening traits](refining.md).
