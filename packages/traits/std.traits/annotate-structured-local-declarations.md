---
name: annotate-structured-local-declarations
path: "**/*.{ts,tsx}"
content:
  - return\s+[A-Za-z_$][\w$]*\s+satisfies\b
  - (?:const|let)\s+[A-Za-z_$][\w$]*\s*=\s*\[\s*\{
subject: Named locals returned with `satisfies Type`, and locals initialized with an array literal of object literals that is only read afterwards. Exclude tests, arrays passed straight to a call such as a schema decoder, and literals returned directly.
assertion: Annotate the declaration with the type, using ReadonlyArray for the array, and drop the `satisfies` from the return.
purpose: State a value's intended shape where it is defined, and give a returned value its named type.
---

```diff
-const reasons = [
+const reasons: ReadonlyArray<{ readonly count: number; readonly label: string }> = [
   { count: unreachable.file, label: "..." }
 ]
```

```diff
-const counts = { file: 0, kept: 0 }
-return counts satisfies PrunedAssessmentCounts
+const counts: PrunedAssessmentCounts = { file: 0, kept: 0 }
+return counts
```
