---
name: arguments-for-cli-query-variants
path: "**/*.{ts,tsx,mts,cts}"
content:
  - Command\.make\(
  - \.command\(
subject: CLI query commands that differ only in the kind of data selected.
assertion: Prefer one query command with a validated selector argument over separate thin command wrappers around a shared command factory when options and behavior are otherwise the same. Keep separate commands when their semantics or interfaces meaningfully differ.
purpose: Keep the CLI and its implementation simple without redundant command indirection.
---

```diff
-const users = Command.make("users").pipe(Command.withHandler(() => show("users")))
-const teams = Command.make("teams").pipe(Command.withHandler(() => show("teams")))
-const list = Command.make("list").pipe(Command.withSubcommands([users, teams]))
+const list = Command.make("list", { kind: Argument.Literals("kind", ["users", "teams"]) }).pipe(
+  Command.withHandler(({ kind }) => show(kind))
+)
```
