---
name: named-types-over-indexed-access
path: "**/*.{ts,tsx}"
content: \b[A-Z]\w*\["\w+"\]
subject: TypeScript type annotations that use an indexed access type such as Container["field"] to refer to one property's type.
assertion: When a named schema or type already exists for the property's type, the annotation references that name directly instead of indexing into the containing type. An indexed access type is acceptable when no named type exists for the property.
purpose: A named type says what the value is without sending the reader through the containing type, and it keeps the annotation from depending on a type it does not need.
---

```diff
 export interface Dismissal {
   readonly location?: PositionRange.PositionRange
   readonly reason: Reason
 }
-readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Dismissal["reason"]>) => void
+readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Reason>) => void
```
