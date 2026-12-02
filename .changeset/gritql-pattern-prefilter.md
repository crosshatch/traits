---
"traits": patch
---

Add an optional `pattern` to traits: one GritQL pattern, or a list of them. A
trait with a pattern is not asked about a file in a language that none of its
patterns is written for, or about a file that does not hold the words its
patterns need. The run reads these words from each pattern and finds them in
each file without another program, in seconds for a large repository. A word in
a comment or a string still counts, so a pattern that needs no word, such as a
regular expression, keeps its trait for every file in its language.

With `--grit`, the `grit` command also finds the patterns, so a trait is asked
only about the segments where a pattern matches code. `grit` searches only the
files that hold the words, with many files in each process, and the run
remembers what it finds by the file's text. It takes minutes over a large
repository. Where a pattern cannot be checked, its trait is asked about every
segment of a file in the pattern's language: when `grit` cannot be run or the
pattern does not compile, which a warning says once, in a file `grit` cannot
parse, and in every file of a `grit` process that fails, uses more CPU time
than its files should take (10 seconds and 1 second for each file), or uses no
CPU time for 60 seconds. Each `grit` process runs with two threads, and the run
starts one for each idle core, so on a busy machine it runs one at a time.
`--dry` counts what the patterns leave out.
