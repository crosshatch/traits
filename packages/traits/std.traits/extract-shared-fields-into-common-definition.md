---
name: extract-shared-fields-into-common-definition
path: "**/*.{ts,tsx}"
subject: Two or more schemas, classes, interfaces or object types that declare the same subset of fields while each also has fields the other lacks.
assertion: Fields shared by types that only partly overlap are declared once in a separate definition. Each type holds that definition as one named field. No type spreads its fields, extends it or intersects with it. Neither type picks the shared fields out of the other, and neither repeats them.
purpose: "A separate definition keeps the common shape in one neutral place, so the copies can't drift apart. Holding it as a named field keeps it a distinct value: it can be passed around whole, and the types aren't coupled just to reuse fields."
---

```diff
+const ProcessExit = S.Struct({ executable: S.String, args: S.Array(S.String), exitCode: S.Int, stderr: S.String })
+
-class ProcessError extends S.TaggedError<ProcessError>()("ProcessError", {
-  executable: S.String,
-  args: S.Array(S.String),
-  exitCode: S.Int,
-  stderr: S.String
-}) {}
+class ProcessError extends S.TaggedError<ProcessError>()("ProcessError", { exit: ProcessExit }) {}

-interface ProcessResult {
-  readonly executable: string
-  readonly args: ReadonlyArray<string>
-  readonly exitCode: number
-  readonly stderr: string
+interface ProcessResult {
+  readonly exit: ProcessExit
   readonly stdout: string
 }
```
