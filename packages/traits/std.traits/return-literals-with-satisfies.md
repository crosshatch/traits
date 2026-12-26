---
name: return-literals-with-satisfies
path: "**/*.{ts,tsx,mts,cts}"
subject: Object or array literals bound to a type-annotated local whose only use is the return that follows.
assertion: Return the literal directly and constrain it with `satisfies Type`. Keep the binding when the value is used for anything other than being returned.
purpose: Remove single-use bindings while keeping the literal checked against its intended type.
---

```diff
-const report: Report = { issues, warnings }
-return report
+return { issues, warnings } satisfies Report
```
