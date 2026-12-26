---
"traits": minor
"@traits/opencode": minor
---

Rename "violation" to "deviation" and "compliant" to "conforming". The
`adherence` score is now `conformance`, and so is the matching reason on
uncertain segments. Reports, CLI output, MCP results and the labels sent to the
decision model all use the new terms.

Update scripts and workflows that use the old names:

- `traits check --fix-violations` is now `--fix-deviations`.
- `traits check --after confirm` is now `--review`.
- The action inputs `fix_violations` and `confirm` are now `fix_deviations` and
  `review`.
- The telemetry attributes are now `traits.fix_deviations`, `traits.review`,
  `traits.deviations.before` and `traits.deviations.after`.
- `@traits/opencode` exports `TraitDeviationError` in place of
  `TraitViolationError`.

Existing `traits.sqlite` files need two columns of `segments` renamed in place:
`violationProbability` to `deviationProbability` and `compliantProbability` to
`conformingProbability`.
