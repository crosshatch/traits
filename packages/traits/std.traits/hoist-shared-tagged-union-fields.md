---
name: hoist-shared-tagged-union-fields
path: "**/*.{ts,tsx}"
content: TaggedUnion\(|TaggedStruct\(
subject: Effect Schema tagged unions in which every case declares the same field with the same schema.
assertion: Declare the shared field once on an enclosing struct that nests the tagged union in a separate field. Do not repeat the field in each case, and do not convert the union to S.Union just to add it to every member with mapMembers.
purpose: Effect's S.TaggedUnion has no built-in way to map its members. Hoisting the shared field keeps the tagged union and its case constructors intact. It also states the field once and makes clear that it does not depend on the case.
---

```diff
-export const Outcome = S.TaggedUnion({
-  Approved: { evolutions: S.Array(EvolveInput), instructions: S.String },
-  Dismissed: { instructions: S.String }
-})
+export const Status = S.TaggedUnion({
+  Approved: { evolutions: S.Array(EvolveInput) },
+  Dismissed: {}
+})
+
+export const Outcome = S.Struct({ status: Status, instructions: S.String })
```
