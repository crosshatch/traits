---
"traits": minor
---

This is a breaking change for Traits 0.7 projects. Checks will skip every
existing Markdown trait until you rename its file from `.md` to `.trait`. Keep
the Markdown content and YAML frontmatter. Update trait paths in `traits.json`
and scripts, change metatrait globs to `**/*.trait`, and upgrade shared
collections. Run `traits list traits` to verify discovery.

You can now put a trait anywhere in the workspace, including beside the code it
governs.
