---
name: established-domain-terms-in-names
path: "**/*.{ts,tsx}"
subject: Names of new or renamed types, schemas, fields, variables and functions that refer to a concept the codebase already names, such as a tension, a finding or an adoption.
assertion: The name uses the term the codebase already uses for that concept, not a synonym. In particular, it does not reuse a word that the codebase already gives a narrower meaning. To confirm a finding, search the codebase for the concept's existing term.
purpose: One term per concept lets readers and agents find every place a concept appears, and a word that already has a narrower meaning misleads them about what the value holds.
---

`Tension` is the established term, and `contradiction` is only one of its relations, so a change with its tensions is not called a conflict:

```diff
-const Conflict = S.Struct({ change: Evolution.EvolveInput, tensions: S.Array(Tension.Tension) })
-Reconcile: { conflicts: S.Array(Conflict) }
+const ChangeInTension = S.Struct({ change: Evolution.EvolveInput, tensions: S.Array(Tension.Tension) })
+Reconcile: { changes: S.Array(ChangeInTension) }
```
