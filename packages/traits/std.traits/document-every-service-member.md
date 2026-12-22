---
name: document-every-service-member
path: "**/*.{ts,tsx,mts,cts}"
content: Context\.(Service|Tag|GenericTag)\b|Effect\.Service\b
subject: Members of the shape declared for an Effect service, such as the type argument of Context.Service.
assertion: Give each member its own /** ... */ doc comment directly above it, even when a neighbouring comment covers a closely related member.
purpose: Make each service operation understandable from its declaration, without reading the implementation.
---

```diff
 /** Whether evolutions are recorded. */
 readonly enabled: Effect.Effect<boolean, DatabaseError>
+/** Starts recording, continuing the journal of a checkout that already has one. */
 readonly enable: Effect.Effect<void, DatabaseError>
```
