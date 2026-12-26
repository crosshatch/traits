---
name: no-unneeded-helper-variants
path: "**/*.{ts,tsx}"
subject: An exported helper that is a variant of another helper (for example a compact, strict, or sync form of an existing function), and how callers use it.
assertion: At least one current caller needs the variant's distinct behavior and would get a different result from the main helper. Otherwise remove the variant and point its callers at the main helper.
purpose: Each needless variant makes the module bigger and makes readers work out which form to use and why they differ.
---
