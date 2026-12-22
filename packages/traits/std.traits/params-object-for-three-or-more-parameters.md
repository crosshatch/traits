---
name: params-object-for-three-or-more-parameters
path: "**/*.{ts,tsx}"
subject:
  Function, method and constructor signatures with three or more positional
  parameters. Exclude signatures dictated by an external interface or callback
  contract.
assertion:
  Take a single params object with named fields instead of three or more
  positional parameters.
purpose: Keep call sites readable and prevent argument-order mistakes.
---

```diff
-const createSession = (userId: string, ttl: number, scope: Scope) => ...
-createSession(id, 60, scope)
+const createSession = ({ userId, ttl, scope }: {
+  userId: string
+  ttl: number
+  scope: Scope
+}) => ...
+createSession({ userId: id, ttl: 60, scope })
```
