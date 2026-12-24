---
name: default-malformed-informational-usage-to-zero
path: packages/traits/**/*.ts
content:
  - "[Tt]okens?\\b"
  - "[Uu]sage"
  - "[Ss]pend"
subject: Converting provider responses to spend records, as Allowance/DecisionSpend.ts and Allowance/TokenCounts.ts do. Exclude reads of persisted usage.
assertion: Default missing, negative, fractional or non-finite informational token counts to zero independently. Preserve valid counts and charges. Treat missing or malformed prices as unpriced, never free. Propagate spend construction failures without attaching partial records.
purpose: Bad telemetry must not interrupt decisions or hide real charges.
---
