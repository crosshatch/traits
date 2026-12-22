---
name: named-subsets-over-omit
path: "**/*.{ts,tsx,mts,cts}"
content: \bOmit<
subject: TypeScript types that carve a subset out of a larger type with Omit<...>. Exclude Omit applied to a type a library generates, such as Drizzle's $inferInsert and $inferSelect row types.
assertion: Decompose the larger type into smaller named types and compose them, so the needed subset has its own name, instead of deriving it with Omit.
purpose: Omit generally means the types were not modeled as well as they could have been or were not decomposed enough.
---

```diff
-interface OpenPrompt {
+interface PromptContext {
   readonly clientId: number
   readonly balance: Balance
+}
+
+interface OpenPrompt {
+  readonly context: PromptContext
   readonly request: Request
 }

-const delegate = (params: Omit<OpenPrompt, "request">) => ...
+const delegate = (context: PromptContext) => ...
```
