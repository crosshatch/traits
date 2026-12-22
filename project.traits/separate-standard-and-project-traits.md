---
name: separate-standard-and-project-traits
meta: true
path:
  - traits/**/*.md
  - "**/*traits/*.md"
  - "**/*.trait.md"
subject: Placement of trait definitions in this repository.
assertion: "Keep portable conventions in packages/traits/std.traits/ and traits that depend on this project's modules, paths or behavior in project.traits/. Judge portability by the trait itself, even when its path filter is narrow. Keep metatraits in the same collections as their peers and mark them with meta: true."
purpose: Keep shared collections portable and repository-specific traits easy to find.
---
