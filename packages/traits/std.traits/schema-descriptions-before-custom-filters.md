---
name: schema-descriptions-before-custom-filters
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Existing description annotations on Effect schemas ending in a custom
  S.makeFilter check. Exclude .annotateKey, transformations and final built-in
  checks.
assertion:
  Move .annotate({ description }) before .check(...) and verify the generated
  JSON Schema. Branding the checked schema or describing the filter itself
  cannot preserve the description.
purpose:
  Trailing annotations attach to the custom filter, which JSON Schema omits.
---
