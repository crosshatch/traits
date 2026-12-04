---
name: prefer-patch-changesets
subject: Markdown changesets and release increment selection.
assertion: Prefer patch changesets by default. Use a minor changeset only when
  there is a compelling reason for a minor release.
purpose: Keep routine release increments conservative and reserve larger
  increments for justified changes.
---
```diff
 ---
-"traits": minor
+"traits": patch
 ---
```
