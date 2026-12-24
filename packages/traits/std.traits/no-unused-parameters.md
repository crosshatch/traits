---
name: no-unused-parameters
path: "**/*.{ts,tsx}"
subject: A parameter or options-object field of a function or service method, and how its callers use it.
assertion: "At least one current caller needs the parameter: it passes a value that changes the result, or it relies on the default. A parameter that no caller passes, that every caller passes the same value for, or that exists only for a possible future case is a deviation. Fix it by removing the parameter and putting its behavior or fixed value directly in the implementation."
purpose: A parameter that no caller needs makes the signature bigger and the code harder to read and test. Readers have to work out what each option is for, even though a direct implementation would show it.
---

Counter-example from review: `WorkspaceFiles.select({ filter, extra })` keeps both fields. `Input.select` and `Trait.discover` pass different filters, and `Trait.discover` passes the files `whitelist` adds as `extra`, which must go through the same exclude and symlink checks.
