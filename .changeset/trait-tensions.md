---
"traits": patch
---

`traits tensions` finds traits that duplicate, contradict or overlap one
another. Every trait is compared with every other by the decision model, and the
answers are saved in `traits.sqlite`, so a later run asks only about traits that
changed. Predictions at or below 50% are reported as uncertain, and `--verbose`
shows saved dismissals. The command exits with 1 when tensions remain and 2 when
some pairs could not be compared.

A check makes the same comparison before it assesses files. Neither trait of a
contradicting pair is checked until the contradiction is resolved or dismissed:
the pairs are listed in `report.contradictions` and in CLI output, and
`traits check` exits with 1. Comparisons count against the allowance. A check
stops when it runs out during comparison and reuses the saved comparisons on
retry, and pairs the model leaves unanswered make the check incomplete, counted
in `report.incompleteComparisons`.
