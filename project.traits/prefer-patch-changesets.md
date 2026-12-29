---
name: prefer-patch-changesets
path: .changeset/*.md
content: '^"[^"]+": (?:minor|major)'
subject: The release increment a changeset selects for a package.
assertion: A changeset selects patch unless there is a compelling reason for a larger release. While a package's major version is 0, minor is for a breaking change, which caret (^) ranges treat as incompatible and which the changeset then explains with migration steps. An additive feature or a fix is a patch.
purpose: Routine release increments stay conservative, so a minor release tells users that something they rely on changed.
---

```diff
 ---
-"traits": minor
+"traits": patch
 ---
```
