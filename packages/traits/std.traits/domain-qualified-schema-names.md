---
name: domain-qualified-schema-names
path: "**/*.{ts,tsx}"
subject: Exported Effect Schema definitions named only Outcome, Result or Status.
assertion: Qualify the name with its domain, as in TraitAdoptionOutcome, even when consumers reach it through a namespace import.
purpose: Keep schema names unambiguous wherever the module namespace is not visible.
---

```diff
-export type Outcome = typeof Outcome.Type
-export const Outcome = S.TaggedUnion({ ... })
+export type TraitAdoptionOutcome = typeof TraitAdoptionOutcome.Type
+export const TraitAdoptionOutcome = S.TaggedUnion({ ... })
```
