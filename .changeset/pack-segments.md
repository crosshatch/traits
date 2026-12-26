---
"traits": minor
---

Check a file whole when it fits in 4,000 tokens. A larger file is still cut at
the boundaries of its own units, such as top-level statements, Markdown blocks
and configuration sections, and consecutive units are now joined up to that size
instead of being checked one at a time. A check asks far fewer questions, and
the model sees the code around each construct.

A finding now covers a larger range, often the whole file, and so does its
dismissal. The `check` and `dismiss` tools and the review prompt tell the
reviewer to dismiss a finding only after confirming that nothing in its
location, or in the whole file when it has no location, deviates from the trait.
