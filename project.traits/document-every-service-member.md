---
name: document-every-service-member
path: packages/traits/**/*.ts
content: Context\.(Service|Tag|GenericTag)\b|Effect\.Service\b
subject: Members of the shape declared for an Effect service, such as the type argument of Context.Service.
assertion: Each member of the service shape has its own /** ... */ doc comment directly above it. A comment on a neighbouring member does not count, even when the members are closely related, such as enabled and enable.
purpose: Make each operation of a service understandable from its declaration, without reading the implementation or a neighbouring member's comment.
---

```diff
 /** Whether evolutions are recorded. */
 readonly enabled: Effect.Effect<boolean, DatabaseError>
+/** Starts recording, continuing the journal of a checkout that already has one. */
 readonly enable: Effect.Effect<void, DatabaseError>
```
