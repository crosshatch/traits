---
name: attach-documentation-to-type-symbols
path: "**/*.{ts,tsx,mts,cts}"
content: \btype\s+[A-Za-z_$]
subject:
  TypeScript aliases paired with same-name values where a comment explains their
  shared domain concept.
assertion:
  Move the explanation into /** ... */ JSDoc immediately above the alias. Leave
  runtime-specific comments, implementation notes and diagnostic directives
  where they apply.
purpose: Expose the documentation on hover and at the type declaration.
---
