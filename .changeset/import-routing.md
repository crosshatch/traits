---
"traits": patch
---

Experiment for discussion: a trait can name `uses`, the modules or imported
names that code it applies to must refer to, such as `effect`, `sqlalchemy` or
`react::useEffect`. The imports of JavaScript and TypeScript files are read with
the parser that divides them into segments, and those of Python files from their
import statements. A segment that refers to none of a trait's `uses` is not asked
about for that trait; a segment that refers to no imported name counts as
referring to every import of its file, and files in other languages are never
left out. A trait without `uses` is checked as before. Reports and `--dry` count
the checks left out this way.
