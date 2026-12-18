# Reviewing violations and disputing false positives

A dispute records why a finding is a false positive. You can ask an agent to
review findings through the CLI or submit verified disputes directly through
[MCP](#recording-disputes-through-mcp).

## Reviewing findings with the CLI

By default, `traits evaluate` stops after reporting findings. To request a
review, [configure an agent](preludes.md#configuring-the-agent) and choose a
mode.

- `traits evaluate --after confirm` uses the agent's read arguments and applies
  disputes without repeating compliance checks. Custom commands must enforce
  read-only access themselves.
- `traits evaluate --after fix` allows edits and verifies them using the
  remaining evaluation budget.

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

A dispute applies only while the file, trait and evaluator digests match the
original finding. Changing the decision provider, model or threshold invalidates
saved assessments and disputes. Changing the budget or concurrency preserves
them. Traits uses the configured model ID, so a change behind the same provider
alias goes undetected.

Even an edit elsewhere in the same file invalidates the dispute. Changed files
and traits are checked normally using the remaining budget.
