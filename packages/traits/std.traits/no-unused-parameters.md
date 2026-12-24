---
name: no-unused-parameters
path: "**/*.{ts,tsx}"
subject: A parameter or options-object field of a function or service method, and how its callers use it.
assertion: "At least one current caller passes a value that changes the result, or relies on the default. A parameter that no caller passes, that every caller passes the same value for, or that exists only for a possible future case is unused: remove it and put its behavior or fixed value in the implementation."
purpose: A parameter no caller needs enlarges the signature and makes readers work out what it is for.
---
