---
"traits": patch
---

Reuse answers across renames and moves. A trait's new `location` field, and
`location` in `traits/config.json` for traits that do not set it, say whether
the model is shown where a file lives. Traits that are not shown it are asked
about the text alone, and their answers are remembered by the text, so a renamed
or moved file, or the same text in another file, is not asked about again. The
setting is `true` when omitted, so answers do not change unless a workspace
turns it off; a trait about where code is kept or what files are named then sets
`location: true`.
