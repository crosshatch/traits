---
name: reuse-branded-domain-types
path: "**/*.{ts,tsx}"
subject:
  TypeScript fields, parameters, return values and other values representing a
  domain concept.
assertion:
  Check the project's schemas and domain modules for an existing validated
  branded type or union. Reuse it when both meaning and range match. A primitive
  is fine when no type matches, including when the raw value still needs
  validation.
purpose:
  Preserve validation guarantees and keep values from different domains
  distinct.
---

```diff
-  readonly owner: string
+  readonly owner: UserId
```
