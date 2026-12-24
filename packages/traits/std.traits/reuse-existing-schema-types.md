---
name: reuse-existing-schema-types
path: "**/*.{ts,tsx}"
content: ^(export )?(interface|type) \w+
subject: Hand-written TypeScript interfaces or object types that describe a value's fields. Exclude a generic type declared beside the schema constructor function it describes, where deriving it would need ReturnType.
assertion: A type whose fields match an existing schema or type is taken from that definition, directly or by extending, picking from or deriving from it, instead of being declared as a parallel interface that repeats the fields. Declare a new type only when no existing definition has the same fields and meaning.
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
