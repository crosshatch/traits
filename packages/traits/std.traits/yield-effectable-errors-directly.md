---
name: yield-effectable-errors-directly
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Effect failures returned or yielded inline, through variables or parameters,
  including arrow functions and service stubs. Exclude callbacks producing plain
  errors for filterOrFail, fromOption, try, tryPromise or mapError.
assertion:
  Return or yield effectable errors directly, including Data.TaggedError,
  S.TaggedError and PlatformError instances regardless of constructor or
  factory. Reserve Effect.fail for non-effectable errors.
purpose: Avoid wrapping a value that already represents a failing Effect.
---
