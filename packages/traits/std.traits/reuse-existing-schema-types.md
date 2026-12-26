---
name: reuse-existing-schema-types
path: "**/*.{ts,tsx}"
content: ^(export )?(interface|type) \w+
subject: Hand-written TypeScript interfaces or object types that describe a value's fields. Exclude a generic type declared beside the schema constructor function it describes, where deriving it would need ReturnType.
assertion: Use the existing definition when a type has the same fields and meaning. Do not repeat the fields of an existing type in a parallel interface.
purpose: With one definition, a field that is added, renamed or retyped changes every user at once. A parallel copy drifts out of step without anyone noticing.
---

```diff
 export const CustomAgent = S.Struct({ command: ..., args: ..., read: ..., edit: ..., timeout: ... })
-interface ResolvedAgent {
-  readonly command: string
-  readonly args: ReadonlyArray<string>
-  ...
-}
-export const resolveAgent = (agent: AgentConfig): ResolvedAgent => ...
+export const resolveAgent = (agent: AgentConfig): CustomAgent => ...
```
