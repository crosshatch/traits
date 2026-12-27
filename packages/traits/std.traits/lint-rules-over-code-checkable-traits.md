---
name: lint-rules-over-code-checkable-traits
path:
  - "**/*traits/*.md"
  - "**/*.trait.md"
subject: Trait definitions that have an assertion.
assertion: Something in the trait would make it difficult or impossible for a lint rule written purely as code, with no model, to report its violations reliably without false positives. Examples are judging intent, meaning, naming quality, whether an exception applies, or context that static analysis cannot reach. A trait whose violations such a lint rule could report reliably does not conform.
purpose: A lint rule is exact, instant and free, while a trait costs model requests and returns a probability. Traits are for what only a model can judge.
---

Replace a nonconforming trait with a lint rule that enforces it, then remove the trait.
