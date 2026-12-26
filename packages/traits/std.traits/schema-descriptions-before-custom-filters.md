---
name: schema-descriptions-before-custom-filters
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect schemas that have a description annotation and end in a custom S.makeFilter check. Exclude .annotateKey, transformations and schemas whose final check is built in.
assertion: .annotate({ description }) comes before .check(...). Branding the checked schema or describing the filter itself does not preserve the description. After moving it, verify the generated JSON Schema.
purpose: A trailing annotation attaches to the custom filter, which JSON Schema omits.
---

```diff
-S.Array(Item).check(S.makeFilter(/* … */)).annotate({ description: "…" })
+S.Array(Item).annotate({ description: "…" }).check(S.makeFilter(/* … */))
```
