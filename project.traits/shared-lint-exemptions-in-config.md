---
name: shared-lint-exemptions-in-config
path: "**/*.{ts,tsx,mts,cts,js,mjs}"
content: oxlint-disable
subject: oxlint disable comments (oxlint-disable, oxlint-disable-next-line) in source files.
assertion: A disable comment is used only for an exemption specific to that line or file. When the same reason applies to several files, whether every file in a directory or a group that a glob can name such as `*Vite.ts`, the rule is turned off for them with one `overrides` entry in the lint config of vite.config.ts. When it applies wherever the rule could fire, such as a project-wide decision to use experimental Effect APIs, the rule is turned off globally in that config.
purpose: Keep a lint exemption that holds for several files or the whole project in one reviewable place, instead of repeating the same disable comment in every file and line.
---

```diff
--- a/oxlints/no_package_self_import.ts
+++ b/oxlints/no_package_self_import.ts
-// oxlint-disable-next-line effecttsgo/node-builtin-import -- …
 import Fs from "node:fs"
--- a/vite.config.ts
+++ b/vite.config.ts
+    overrides: [{ files: ["oxlints/**"], rules: { "effecttsgo/node-builtin-import": "off" } }],
```
