---
name: default-malformed-informational-usage-to-zero
path: packages/traits/**/*.ts
content:
  - "[Tt]okens?\\b"
  - "[Uu]sage"
subject: Converting the token counts of a provider response to a spend record, as schema/TokenCounts.ts does. Exclude reads of persisted usage.
assertion: Each informational token count that is missing, negative, fractional or non-finite is defaulted to zero on its own, without affecting the other counts. Valid counts are kept as reported.
purpose: Token counts are informational, so a bad one must not interrupt a decision or discard the counts beside it.
---
