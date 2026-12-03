---
name: tagged-union-case-guards
subject: Case checks and filtering for tagged unions with built-in guards in
  TypeScript or TSX.
assertion: 'Use tagged unions’ built-in case guards when testing or filtering
  cases rather than manually comparing the tag:
  Array.filter(TraitExpression.guards.Fail), not Array.filter((value) =>
  value._tag === "Fail").'
purpose: Keep case detection aligned with union definitions and preserve useful
  type narrowing without manual tag checks.
---
```diff
-const failures = Array.filter(results, (result) => result._tag === "Fail")
+const failures = Array.filter(results, Outcome.guards.Fail)
```
