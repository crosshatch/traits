---
name: avoid-unnecessary-operation-error-wrappers
path: "**/*.{ts,tsx,mts,cts}"
content:
  - mapError
  - catchTag
  - Effect\.catch
  - "\\bcatch:"
subject: Custom errors constructed from an existing Effect failure via mapError, catch, catchTag, or an Effect.try/tryPromise catch. Excludes errors raised for new conditions (e.g. Effect.filterOrFail), a try/tryPromise catch giving a raw exception from a non-Effect API (such as localStorage) its first typed error, and error channels of abstract service/plugin contracts.
assertion: "Do not introduce a custom wrapper where the existing error suffices. Judge each wrapper on its own. A wrapper is justified only when it is needed for recovery (callers distinguish it from other failures) or for a meaningful external boundary. A meaningful external boundary is any of: (1) a public package export or a service/plugin contract implemented elsewhere; (2) a transport adapter mapping to a serializable failure schema (e.g. an MCP tool or RPC failure); (3) a user- or agent-facing message with remediation the built-in error lacks, such as a file to create or a command to run; (4) redaction, e.g. deliberately dropping a cause that could retain secrets or sensitive input; (5) keeping an operation's own failures distinct from caller-supplied errors it passes through; (6) a process boundary that gives failures runtime behavior the existing errors lack, such as a documented exit code set via Runtime.errorExitCode. NOT a meaningful boundary: generic text such as \"check your network and retry\", or repeating a path/URL the built-in error already carries."
purpose: Avoid redundant error abstractions that obscure useful existing failure information.
---

```diff
-const read = fs.readFileString(path).pipe(
-  Effect.mapError((cause) => ReadFailed.make({ path, cause, message: `Failed to read ${path}` }))
-)
+const read = fs.readFileString(path)
```
