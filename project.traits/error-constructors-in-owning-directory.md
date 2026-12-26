---
name: error-constructors-in-owning-directory
path: packages/traits/**/*.ts
subject: Helpers in the traits package that only construct another directory's error type or map a value to it, such as wrapping a SchemaError as a DatabaseError with an InvalidData reason.
assertion: Define each such helper once, in the directory that owns the error type (for example Database/ for DatabaseError), and use it from there. Consuming modules, such as stores in other directories, do not keep their own private copy.
purpose: Keep one definition of how each error is built, so consumers stay consistent and changes to the error type happen in one place.
---

```diff
 // Evolution/ProposalQueue.ts
-const invalidData = (cause: S.SchemaError) =>
-  Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.InvalidData.make({ cause }) })
-
-Effect.mapError(invalidData)
+Effect.mapError(Database.invalidData)
```
