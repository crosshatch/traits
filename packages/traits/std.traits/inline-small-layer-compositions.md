---
name: inline-small-layer-compositions
path: "**/*.{ts,tsx,mts,cts}"
content: Layer\.
subject: Modules whose only export is a short composition of layers defined elsewhere, such as a single `Agent.layer.pipe(Layer.provideMerge(Preflight.layer()))` expression.
assertion: Don't create a dedicated module that only exports a small layer composition. Write the composition inline wherever it is provided. A separate module is justified only if the composition is more than a short expression or adds its own logic or configuration.
purpose: Readers can see at the use site which services are provided, without opening a module that adds nothing but a name for a one-line composition.
---

```diff
-// TraitsNodeServices.ts
-export const layer = Agent.layer.pipe(Layer.provideMerge(Preflight.layer()))
-
-// Mcp/Reflect.ts
-}, Effect.provide(TraitsNodeServices.layer))
+// Mcp/Reflect.ts
+}, Effect.provide(Agent.layer.pipe(Layer.provideMerge(Preflight.layer()))))
```
