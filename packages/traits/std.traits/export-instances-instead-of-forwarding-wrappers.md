---
name: export-instances-instead-of-forwarding-wrappers
path:
  - "**/*.{ts,tsx,js,jsx,mts,cts}"
content: =>\s*\w+\.\w+\(
subject: Module-level exports that wrap a method of an existing object or class instance
assertion: When a wrapper only forwards its arguments to a method, export the instance and call the method directly. Keep wrappers that add behavior, such as validation or fallback handling, and wrappers that first obtain the instance at call time, such as resolving a service from context, because there is no module-level instance to export.
purpose: Avoid an extra API layer that duplicates an existing method.
---

```diff
-const usd = new Intl.NumberFormat("en-US", options)
-export const format = (amount: number) => usd.format(amount)
+export const usd = new Intl.NumberFormat("en-US", options)
```
