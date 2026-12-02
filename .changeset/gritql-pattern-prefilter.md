---
"traits": patch
---

Add an optional `pattern` to traits: one GritQL pattern, or a list of them. A
trait with a pattern is asked about a segment only when the pattern matches code
inside it, so the same words in a comment or a string do not count. A file in a
language none of its patterns is written for is not asked about the trait. The
`grit` command finds the patterns of every trait in each file, eight at a time,
and the run remembers what it finds by the file's text. Where a pattern cannot
be checked, its trait is asked about every segment of a file in the pattern's
language: when `grit` cannot be run or the pattern does not compile, which a
warning says once, and in a file `grit` cannot parse or does not finish within
10 seconds. `--dry` counts what the patterns leave out.
