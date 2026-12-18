---
"traits": patch
---

Evaluation asks a separate question for each trait and source segment while
sharing excerpts across questions in the same request. TypeScript findings
report the affected syntax segment's line range when available. Requests are
sized to the model's limits and split automatically when a provider rejects one.
