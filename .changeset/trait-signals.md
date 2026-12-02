---
"traits": patch
---

Add `signals` to traits: words, or the starts of words, that the path or text of
what a trait applies to almost always contains, as one string or a list of up
to 50. Letter case does not count, so `paginat` is found in `Paginated` and
`pagination`. A segment is checked against a trait with anchors or signals only
when its text contains one of the anchors, or its text or file path one of the
signals. Signals suit a trait whose code names no one identifier but uses the
words of its subject; anchors stay exact.
