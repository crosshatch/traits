---
name: inline-single-use-module-bindings
path: "**/*.{ts,tsx,mts,cts}"
subject: Unexported module-level const bindings that name the result of a plain expression, such as a helper applied to a schema, and are referenced exactly once in the module.
assertion: Write the expression at its one use site instead of binding it at module level. Keep the binding when it is exported or referenced more than once.
purpose: Readers see each value where it is used and do not have to trace a name that only adds indirection.
---

```diff
-const parse = Frontmatter.parse(TraitFrontmatter)
-
 export const resolve = Effect.fn("Trait.resolve")(function* (input: Input) {
-  const { frontmatter, body } = yield* parse(input)
+  const { frontmatter, body } = yield* Frontmatter.parse(TraitFrontmatter)(input)
```
