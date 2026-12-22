---
name: recoverable-outcomes-as-results
path: "**/*.{ts,tsx,mts,cts}"
subject: Effectful per-item operations whose callers record an expected failure and continue independent work.
assertion: Return the item's success or expected failure as a typed Result in the Effect success channel. Keep failures that should abort the operation in the Effect error channel. Convert only the expected failures at the boundary where their meaning is known.
purpose: Make recoverable outcomes explicit so callers can continue independent work without reclassifying operational errors.
---
