---
name: pipe-immediate-curried-applications
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
subject:
  Curried calls immediately applied to a value (including a function), even when
  nested, multiline, yielded or followed by .pipe. Exclude definition builders
  such as Effect.fn, S.TaggedError, Context.Service and test layer declarations.
assertion:
  Write pipe(value, fn(args)) instead of fn(args)(value), even for one operation
  without a data-first overload. Leave stored functions, single calls, .pipe
  methods and data-first overloads alone.
purpose: Show the value and operations in execution order.
---
