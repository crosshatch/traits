# Reviewing violations and disputing false positives

A dispute records why a finding is a false positive. You can ask an agent to
review findings through the CLI or submit verified disputes directly through
[MCP](#recording-disputes-through-mcp).

## Reviewing inconclusive scores

Traits uses one ordered pair of cutoffs for both decisions. The default in
`traits.json` is `"threshold": [0.45, 0.55]`. Both cutoffs must fall within the
interval from 0 to 1. Equal cutoffs disable the inconclusive range. To preserve
a previous `"threshold": 0.6` setting, use `"threshold": [0.6, 0.6]`.

Each evaluation saves its threshold pair once at the root of `traits.state`.
Changing the pair reuses cached scores and drops disputes for segments that no
longer qualify as violations.

| Score                         | Applicability      | Adherence            |
| ----------------------------- | ------------------ | -------------------- |
| Below 0.45                    | Subject absent     | Violation            |
| 0.45 up to but excluding 0.55 | Review the subject | Review the assertion |
| 0.55 or above                 | Subject present    | Compliant            |

Traits checks applicability first. If the subject is absent, it skips the
segment. If the subject match is inconclusive, the example gets the reason
`applicability` even when the assertion score is also uncertain. Only when the
subject applies does Traits interpret adherence, the probability that the
assertion holds given that the subject is present.

The CLI and MCP's `report.inconclusive` group uncertain scores by trait. Each
group includes the range, trait wording and every inconclusive segment in
evaluation order. The length of the `segments` array gives the total count. Each
segment identifies the file. A missing location means the whole file. Every
segment includes an applicability score. Traits omits adherence only when
applicability is zero.

For `applicability`, inspect the source and consider whether the subject needs a
clearer scope. For `adherence`, look for ambiguity in the assertion. Propose any
revision with a concrete example. Inconclusive scores never trigger source
edits, receive dispute IDs, start a review agent or change the exit code.
Incomplete checks still need a retry.

## Reviewing findings with the CLI

By default, `traits evaluate` stops after reporting findings. To request a
review, [configure an agent](preludes.md#configuring-the-agent) and choose a
mode.

- `traits evaluate --after confirm` uses the agent's read arguments and applies
  disputes without repeating compliance checks. Custom commands must enforce
  read-only access themselves.
- `traits evaluate --after fix` allows edits and verifies them using the
  remaining evaluation budget. The CLI shows counts before editing and lists
  remaining violations and unfinished checks after verification. It summarizes
  inconclusive segments in one line. Add `--verbose` to see the initial report
  and full inconclusive details.

Both modes skip the agent when there are no violations. The agent receives the
report grouped by file. Each entry in a file’s `violations` array has an `id`,
numbered from 1 across the entire review. Unfinished checks appear in that
file’s `incomplete` array and have no IDs.

The fix summary matches findings by path, trait, and exact source range. A
shifted range can appear as one fixed finding and one new finding. A finding
that disappears during an incomplete check counts as unverified.

## How Traits reads agent output

Both modes capture the agent’s stdout for dispute extraction. Traits prints one
line per accepted dispute, using the same location and trait as the original
violation. For example, `file.ts:2:5-3:1  disputed  example`. The agent’s
explanation stays out of the terminal. Diagnostics written to stderr remain
visible and are excluded from extraction.

The agent should explain each false positive on a separate line of at most 2,000
characters, including the finding ID and concrete evidence. For example,
`#2 is a false positive because this literal is encoded test input.`

Traits sends the agent's stdout and the original findings to the decision model.
For each finding, the model selects a line that explicitly disputes it or
selects none. Traits requires a probability above 50% for a selected line and
rejects conflicting IDs and reused lines.

Extraction shares the evaluation budget and may batch large reports. If the
budget runs out before extraction or the response is invalid, Traits saves no
new disputes and reports an incomplete run. A successful edit with empty stdout
skips extraction.

## Recording disputes through MCP

Call `dispute` once with the verified false positives from the latest `evaluate`
response. Give each finding its own evidence. This makes no model call.

```json
{
  "disputes": [
    { "id": 2, "reason": "This literal is encoded test input." },
    {
      "id": 5,
      "reason": "The caller validates the path before passing it here."
    }
  ]
}
```

The response lists `accepted` and `rejected` IDs. When any ID is rejected,
`rejectionReasons` maps it to a reason such as `Duplicate`, `UnknownOrExpired`,
`Changed`, `Unreadable`, or `NoLongerApplicable`. Check file access for
`Unreadable`. Other valid entries in the batch still apply.

Only cacheable violations receive IDs. Each ID expires when its dispute is
accepted or the next evaluation succeeds. A failed evaluation leaves the
previous IDs available. You can retry a rejected ID after correcting the
problem, as long as the file and trait still match the original finding.

## Saved disputes

Only the disputed segment passes. Its original adherence score stays intact.
Traits saves the explanation in `disputed` alongside the score in `traits.state`
for cacheable assessments. Unfinished assessments and traits with preludes are
not cached.

A dispute applies only while the file and trait digests match the original
finding and the decision model stays the same. Traits stores the configured
`provider/model` string in the top-level `model` field of `traits.state`.
Changing either part invalidates the whole cache, including disputes. A change
behind the same provider alias goes undetected.

Threshold changes reuse saved probabilities without calling the model. On
reevaluation, Traits keeps a dispute only if the same segment would still
violate the trait. Changing the budget or concurrency preserves saved scores and
disputes. When upgrading from a single cutoff, back up and remove the old
`traits.state` before evaluating. Those snapshots lack some adherence scores and
fail validation. The next evaluation starts with an empty cache and no saved
disputes.

Even an edit elsewhere in the same file invalidates the dispute. Changed files
and traits are checked normally using the remaining budget.
