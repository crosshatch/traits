---
name: shadow-schemas-with-same-named-types
path: "**/*.{ts,tsx}"
content: typeof [A-Z]\w*\.Type\b
subject: Type annotations that write `typeof X.Type` inline to refer to the decoded type of a schema constant X. Exclude the alias declaration `type X = typeof X.Type` itself.
assertion: The schema constant is shadowed by a type alias of the same name declared beside it, `export type X = typeof X.Type` when the schema is exported, and annotations use the name `X`. The alias declaration is the only place `typeof X.Type` appears.
purpose: One name serves as both the schema and its type, so annotations stay short and do not restate how the type is derived.
---

```diff
+export type AllowanceAnswer = typeof AllowanceAnswer.Type
 export const AllowanceAnswer = S.Struct({ requestId: S.NonEmptyString })
 
-export const submit = Effect.fn("AllowancePrompts.submit")(function* (answer: typeof AllowanceAnswer.Type) {
+export const submit = Effect.fn("AllowancePrompts.submit")(function* (answer: AllowanceAnswer) {
   /* … */
 })
```
