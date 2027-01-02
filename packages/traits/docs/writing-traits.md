---
title: Writing good traits
description: Wording that checks reliably, costs little and is easy to fix.
section: Writing traits
order: 3
---

# Writing good traits

Your agent drafts most traits from your feedback, and you approve each one. This
page covers what makes a draft worth approving, and what to look for when you
edit one by hand.

## One practice per trait

A trait states one practice, with its rationale and exceptions, once. Two
practices in one trait make every finding ambiguous about which one failed, and
one practice split across traits makes them [overlap](tensions.md). When
feedback raises two practices, it yields two traits.

## Scope the subject

The `subject` names the kind of thing the trait governs, broadly enough to find
every case and narrowly enough that the assertion makes sense of each one.

```diff
- subject: Code.
+ subject: Callbacks passed to functions.
```

A vague subject makes applicability uncertain, so findings come back as
[uncertain](results.md#uncertain-findings) instead of conforming or suspicious.
Put limits that a filter can express in `path` or `content` instead, where they
cost nothing.

## Make the assertion checkable

The assertion says what must hold, as a statement a reader could judge true or
false of one excerpt.

```diff
- assertion: Prefer clear names.
+ assertion: Name boolean variables as predicates, such as isReady or hasItems.
```

Keep exceptions in the assertion itself, where the decision model weighs them.
State them once, with enough detail that an agent can recognize and fix a
violation without the conversation the trait came from.

## Say why in the purpose

The purpose explains what the practice protects. It helps the model and your
agent read the assertion as intended, and it tells a future reader whether the
trait still matters. It adds no obligations, so put every requirement in the
assertion.

## Keep the body short

The body is read on every check of every file the trait applies to, so it costs
as much as it is long. Add one only when an example clarifies the fix, and show
each comparison as a single diff with minimal context. Replace incidental
details, such as unchanged strings, with short placeholders.

## Prefer a lint rule when one would do

A lint rule is exact, instant and free, while a trait costs model requests and
returns a probability. When code alone could report every violation reliably,
such as a banned import or a missing `await`, write a lint rule. Traits are for
what only a model can judge: intent, meaning, naming, whether an exception
applies.

The same goes for a practice that depends on other files, such as exporting only
what another module imports. The decision model sees one segment at a time, so
it can only guess, and the findings come back uncertain or wrong whatever the
wording. Use a tool that reads the whole project, such as one that reports
unused exports.

## Write conventions about traits as metatraits

Practices like these can be traits themselves, checked against every trait file.
See [metatraits](metatraits.md).
