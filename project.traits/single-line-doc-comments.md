---
name: single-line-doc-comments
path: "**/*.{ts,tsx}"
content: ^\s*/\*\*\s*$
subject: JSDoc comments on declarations such as functions, types and interfaces.
assertion:
  Each doc comment on a declaration fits on one line (`/** … */`) instead of
  spreading across several lines.
purpose:
  Keep declaration docs short, so they say what the declaration is without
  explaining it at length.
---

```diff
-/**
- * Joins consecutive segments while they fit the token budget, so a file that fits is one segment.
- * A segment that overlaps the one before it is never joined to it.
- */
+/** Joins consecutive segments that do not overlap while they fit the token budget. */
 export const pack = …
```
