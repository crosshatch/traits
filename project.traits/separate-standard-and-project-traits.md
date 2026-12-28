---
name: separate-standard-and-project-traits
path:
  - "**/*traits/*.md"
  - "**/*.trait.md"
subject: Placement of trait definitions in this repository.
assertion: Keep portable conventions in the crosshatch/std.traits repository, which this repository inherits as the std.traits/ submodule, and traits that depend on this project's modules, paths or behavior in project.traits/. A trait whose subject or assertion names one of this project's directories or modules, such as util/, Flags.ts or schema/index.ts, depends on the project. Judge portability by the trait itself, even when its path filter is narrow. Keep metatraits in the same collections as their peers and use path filters to target trait definitions.
purpose: Keep shared collections portable and repository-specific traits easy to find.
---
