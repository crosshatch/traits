---
name: tagged-union-error-reasons
path: "**/*.{ts,tsx}"
content: TaggedError
subject: The `reason` field of Effect tagged error classes, such as those declared with S.TaggedError or Data.TaggedError.
assertion: Declare `reason` as an S.TaggedUnion with one case for each distinct way the operation fails, each case carrying only the data specific to that failure, never as a plain string. Data every case shares belongs on the error itself.
purpose: A tagged reason lets callers handle one failure with Effect.catchReason while others propagate, and keeps each failure's data typed instead of folded into text.
---

```diff
 export class RefinementError extends S.TaggedError<RefinementError>()("RefinementError", {
-  reason: S.String
+  reason: S.TaggedUnion({
+    TraitDefinitionsChanged: {},
+    UnexpectedRefinement: { trait: WorkspacePath }
+  })
 }) {}
```
