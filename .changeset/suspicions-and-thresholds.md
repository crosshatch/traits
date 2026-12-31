---
"traits": patch
---

A check reports suspicions: likely violations that your agent verifies, fixing
the confirmed ones and dismissing false positives. For each trait and segment
the decision model gives the probabilities of `conforming`, `violating` and
`not-applicable`, from which Traits derives an applicability and a conformance
score.

`threshold` in `traits.json` is one pair of cutoffs for both scores,
`[0.45, 0.55]` by default. A conformance below the lower cutoff is a suspicion.
A score between the cutoffs is uncertain: the CLI and `report.uncertain` in MCP
reports group such segments by trait, each saying whether the applicability or
the conformance was uncertain. Uncertain findings do not fail the check or
trigger reviews, and equal cutoffs such as `[0.6, 0.6]` turn them off. Changing
the threshold reuses saved scores.
