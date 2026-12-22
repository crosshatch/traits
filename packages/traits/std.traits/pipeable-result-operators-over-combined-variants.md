---
name: pipeable-result-operators-over-combined-variants
path: "**/*.{ts,tsx,mts,cts}"
subject: TypeScript helper APIs where a variant repeats a base operation and adds an optional, independently useful step that interprets its result.
assertion: Expose the extra step as a pipeable operator when the result can safely carry everything it needs. Read any required metadata from that result so callers supply inputs once. Give the base operation a dual signature when callers need both data-first and data-last forms. Keep a combined helper when the step requires private inputs or access to the operation’s internal state.
purpose: Let callers choose how to interpret a result without duplicating the base operation’s parameters across helper variants.
---

```diff
-ProcessUtil.runChecked(executable, args)
+ChildProcess.make(executable, args).pipe(ProcessUtil.run, ProcessUtil.checked)
```

`run` returns the exit status, output and redacted command metadata. Callers can inspect the status directly or use `checked` to turn a nonzero exit into a `ProcessError`.
