---
name: capture-fixed-inputs-in-local-helpers
subject: Ordinary inputs to helpers used only within one enclosing operation.
  Excludes Effect context services.
assertion: Prefer defining the helper locally and capturing fixed ordinary
  inputs rather than hoisting it and passing the same unchanged inputs at every
  call. Retain broader scope when reuse, a meaningful API boundary, or
  construction costs justify it.
purpose: Keep helper ownership clear and avoid redundant argument plumbing.
---
