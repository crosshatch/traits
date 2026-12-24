---
name: compute-derived-labels-where-used
path: "**/*.{ts,tsx}"
subject: Fields on resolved, normalized or intermediate values that hold a name, display label or other text derived from data the consumer already has.
assertion: The value does not carry such a field. The consumer computes the label where it uses it. Keep the field only when the consumer cannot recompute it, for example because the source data is no longer available there.
purpose: A stored copy of a derived value adds fields to build and pass along, and it can drift from the data it came from.
---

```diff
 interface ResolvedAgent {
-  readonly name: string
-  readonly displayName: string
   readonly command: string
   ...
 }
```
