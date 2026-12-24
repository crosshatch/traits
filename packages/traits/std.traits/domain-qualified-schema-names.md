---
name: domain-qualified-schema-names
path: "**/*.{ts,tsx}"
subject: Exported Effect Schema definitions whose whole name is exactly Answer, Outcome, Result or Status. A name with any other word in it, such as CheckResult, InspectResult, AllowanceAnswer or Verdict, is out of scope.
assertion: Add the domain to the name, as in TraitAdoptionOutcome or AllowanceAnswer. This applies even when consumers reach the schema through a namespace import. Fix a violation by renaming the schema. Moving it to another module or directory doesn't fix the name.
purpose: Schema names stay clear wherever the module namespace isn't visible, such as in error messages, generated JSON Schema and other modules.
---

```diff
-export type Outcome = typeof Outcome.Type
-export const Outcome = S.TaggedUnion({ ... })
+export type TraitAdoptionOutcome = typeof TraitAdoptionOutcome.Type
+export const TraitAdoptionOutcome = S.TaggedUnion({ ... })
```
