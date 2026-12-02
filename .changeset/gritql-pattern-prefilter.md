---
"traits": patch
---

Add an optional `pattern` to traits: one GritQL pattern, or a list of them. A
trait with a pattern is asked about a segment only when the pattern matches code
inside it, and about a file in a language none of its patterns is written for
not at all, so the same words in a comment or a string do not count. The
patterns of every trait are found once per file with the `grit` command, and
what it finds is remembered by the file's text for the rest of the run. When
`grit` cannot be run, or a pattern does not compile, a warning says so once and
the trait is asked about as if it had no pattern. `--dry` counts what the
patterns leave out.
