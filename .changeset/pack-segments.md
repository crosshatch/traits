---
"traits": patch
---

A file that fits in 4,000 tokens is checked whole. A larger file is cut at the
boundaries of its own units, such as top-level statements, Markdown blocks and
configuration sections, and consecutive units are joined up to that size. A
check asks a separate question for each trait and segment while sharing excerpts
across the questions of one request. Requests are sized to the model's limits
and split automatically when a provider rejects one.

A finding covers its segment, often the whole file, and so does its dismissal.
Segment ranges have one-based lines and UTF-16 columns, with an inclusive start
and an exclusive end.
