---
"traits": minor
---

Use one `threshold` pair for applicability and adherence. The default is
`[0.45, 0.55]`. Replace a previous scalar setting such as `0.6` with
`[0.6, 0.6]` to preserve its behavior.

CLI and MCP reports group inconclusive scores by trait. Each group lists every
inconclusive segment in evaluation order. Each segment identifies whether to
review the subject or the assertion. These scores do not fail the evaluation or
trigger reviews. MCP reports can have an empty `files` array with `inconclusive`
groups. Each violation now carries the threshold pair.

The `model` field in `traits.state` now records the configured `provider/model`
string. Changing either part invalidates cached assessments. Changing the
threshold pair reuses saved scores. The pair is stored once at the top of
`traits.state`. Back up and remove snapshots missing a top-level `threshold`
pair or `model` field before upgrading. The next evaluation needs a fresh budget
and does not restore old disputes.
