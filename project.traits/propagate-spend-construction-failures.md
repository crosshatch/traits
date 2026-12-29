---
name: propagate-spend-construction-failures
path: packages/traits/**/*.ts
content: "[Ss]pend"
subject: Code that builds a spend record from a provider response and attaches it to a result, as Allowance/Spend.ts does. Exclude reads of persisted usage.
assertion: A failure to construct a spend record is propagated to the caller. No partial record is attached in its place.
purpose: A partial spend record under-counts what a request cost, and the allowance is then charged the wrong amount without any error.
---
