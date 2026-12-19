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

By default, `traits evaluate` lists the trait and location of each inconclusive
finding. Use `--verbose` to see the subject, assertion, threshold range and
scores.

MCP's `report.inconclusive` groups uncertain scores by trait. Each group
includes the range, trait wording and every inconclusive segment in evaluation
order. The length of the `segments` array gives the total count. Each segment
identifies the file. A missing location means the whole file. Every segment
includes an applicability score. Traits omits adherence only when applicability
is zero.

For `applicability`, inspect the source and consider whether the subject needs a
clearer scope. For `adherence`, look for ambiguity in the assertion. Propose any
revision with a concrete example. Inconclusive scores never trigger source
edits, receive dispute IDs or change the exit code. Incomplete checks still need
a retry.

## Reviewing findings with the CLI

By default, `traits evaluate` stops after reporting findings. To request a
review, [configure an agent](preludes.md#configuring-the-agent) and choose a
mode.

- `traits evaluate --after confirm` uses the agent's read arguments and applies
  disputes without repeating compliance checks. Custom commands must enforce
  read-only access themselves.
- `traits evaluate --fix-violations` allows edits and verifies them using the
  remaining evaluation budget. The CLI shows counts before editing and lists
  remaining violations, unfinished checks and inconclusive findings in the
  outcomes table after verification. Add `--verbose` to see the initial report
  and full inconclusive details.
- `traits evaluate --fix-inconclusives` runs a separate read-only agent when
  there are uncertain findings, even if there are no violations. It receives
  examples grouped by trait. For uncertain applicability it can clarify the
  subject. For uncertain adherence it can clarify the assertion. Each changed
  trait needs a reason. Traits validates each proposal, records the change in
  `traits.journal` and reruns evaluation with the remaining budget. A clearer
  trait can reveal a violation.

Combine both flags to fix source files first, then refine traits using the
verified results. Each pass skips its agent when there is nothing to address.
The two flags replace `--after fix`. Keep `--after confirm` separate for
read-only review. The violation repair agent works directly in the workspace.
Review its changes even if validation fails. Traits does not roll back edits.

### Repeating fixes

Use `traits evaluate --fix-violations --loop` to fix violations introduced by
earlier edits. Bare `--loop` has no pass limit. Use `--loop=N` to cap the total
number of passes including the first, for example
`traits evaluate --fix-violations --fix-inconclusives --loop=3`. Without
`--loop`, the selected fixes run once.

Each pass runs only the selected fixes, in the same order, using the previous
verification results. All passes share one evaluation budget. The loop stops
when no selected fix applies, the evaluation is unchanged, checks are
incomplete, the budget runs out, an error occurs or the pass limit is reached.
Remaining violations still give exit code 1. Inconclusive findings alone still
give 0.

The violation review agent receives the report grouped by file. Each entry in a
file’s `violations` array has an `id`, numbered from 1 across the entire review.
Unfinished checks appear in that file’s `incomplete` array and have no IDs.

The fix summary matches findings by path, trait, and exact source range. A
shifted range can appear as one fixed finding and one new finding. A finding
that disappears during an incomplete check counts as unverified.

## How Traits reads agent output

Violation review captures agent stdout for dispute extraction. For refinement
the agent returns a JSON array on stdout. Each proposal includes `name`,
`reason` and the revised `subject` or `assertion` or both. An empty array leaves
everything unchanged. The CLI lists accepted disputes alongside remaining
findings, preserving the original trait and source range. For example:

```text
  file.ts
    disputed   2:5–3:1    example
    violation  12:1–14:8  prefer-constants

  other.ts
    violation  4:1–4:8  example
```

Each file lists findings in source order, then by trait name for the same
range. Narrow terminals move overflowing columns to indented lines. Redirected
output keeps the file headings and indentation without color. The agent’s
explanation stays out of the terminal.

During evaluation, interactive stderr shows the completed check count and up
to eight checks grouped by file. A spinner marks a running check. A ✗ marks
a recent violation, which review may later dispute. The final report includes
all remaining findings.

Traits shows a spinner and elapsed time on stderr during
review and refinement. The timer measures how long the agent has been running.
CI, redirected stderr and `--verbose` use separate start and finish lines. Use
`--verbose` to see the review and refinement agents’ stderr live. Otherwise a
nonzero exit shows the last 4,096 characters of diagnostics. Redirecting Traits’
stdout saves the report without those messages.

The agent should start each dispute with its finding ID and a false-positive
verdict, followed by concrete evidence on the same line (at most 2,000
characters). A reference to a related finding in the explanation does not change
the target. Give each verdict its own line. For example,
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
