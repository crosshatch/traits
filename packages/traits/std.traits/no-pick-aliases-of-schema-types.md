---
name: no-pick-aliases-of-schema-types
path: "**/*.{ts,tsx,mts,cts}"
content: \bPick<
subject: TypeScript type aliases that use Pick<...> to take a subset of the fields of a schema-derived type.
assertion: Code that needs a subset of a schema type's fields takes the full type instead of a Pick-derived alias. If the subset is a real concept of its own, it is defined as its own schema. It is not declared as a Pick alias.
purpose: A Pick alias adds a second name for part of an existing shape, and nothing defines it as its own concept. Taking the full type keeps the API simple. A subset that matters on its own should be a schema that can be validated, documented and reused.
---

```diff
-export type Settings = Pick<Balance, "limit" | "paused" | "unpriced">
-
-export const configure = ({ expected }: { readonly expected: Settings }) => ...
+export const configure = ({ expected }: { readonly expected: Balance }) => ...
```
