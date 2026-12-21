---
name: inline-single-use-lookup-tables
path: "**/*.ts"
subject:
  Small module-local lookup tables of primitive constants used in one
  expression.
assertion:
  Inline the table at its lookup site when the mapping remains easy to read.
  Keep a separate binding when identity or reuse matters, or when the name
  explains otherwise unclear values.
purpose: Keep small mappings next to the code that uses them.
---
