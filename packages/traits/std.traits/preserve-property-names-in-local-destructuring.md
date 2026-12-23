---
name: preserve-property-names-in-local-destructuring
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
subject: Object properties extracted into local bindings for repeated use.
assertion: "For ordinary data properties, use local object destructuring with the existing property name instead of a differently named alias, and reference that name afterward. An alias is acceptable when the property name would collide with another binding in scope. Do not apply this mechanically to built-in or platform APIs: for browser DOM access such as document.documentElement, retain qualified access or an intentional alias. For getters, live properties, and receiver-sensitive members, preserve access timing, repeated reads, and receiver binding rather than destructuring when it would change behavior or obscure API semantics. This concerns local bindings, not function-parameter destructuring, and does not prohibit meaningful names for transformed results."
purpose: Reduce redundant naming for ordinary data while preserving the semantics and clarity of native APIs and accessors.
---

```diff
-const proposed = params.proposedTrait
-const text = Trait.serialize(proposed)
+const { proposedTrait } = params
+const text = Trait.serialize(proposedTrait)
```
