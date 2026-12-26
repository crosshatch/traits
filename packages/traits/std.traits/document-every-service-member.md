---
name: document-every-service-member
path: "**/*.{ts,tsx,mts,cts}"
content: Context\.(Service|Tag|GenericTag)\b|Effect\.Service\b
subject: Members of an Effect service's declared shape, such as the type argument of Context.Service.
assertion: Each member has its own /** ... */ doc comment directly above it, even when a neighbouring comment covers a closely related member.
purpose: A service operation should be understandable from its declaration alone.
---

```diff
 /** … */
 readonly enabled: Effect.Effect<boolean, DatabaseError>
+/** … */
 readonly enable: Effect.Effect<void, DatabaseError>
```
