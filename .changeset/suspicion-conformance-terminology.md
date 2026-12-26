---
"traits": minor
---

Rename "violation" to "suspicion" for what a check reports, and "compliant" to
"conforming". A suspicion is a likely violation that the agent verifies: it
fixes confirmed violations and dismisses false positives. The `adherence` score
is now `conformance`, and so is the matching reason on uncertain segments. The
decision model's labels are now `conforming`, `violating` and `not-applicable`,
and `scores.probabilities` uses the same keys. Reports, CLI output and MCP
results all use the new terms.

Update scripts and workflows that use the old names:

- `traits check --after confirm` is now `--review`.
- The action input `confirm` is now `review`.
- The telemetry attributes are now `traits.review`, `traits.suspicions.before`
  and `traits.suspicions.after`.

Existing `traits.sqlite` files need two columns of `segments` renamed in place:
`violationProbability` to `violatingProbability` and `compliantProbability` to
`conformingProbability`.
