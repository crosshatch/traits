---
name: propagate-spend-construction-failures
path: packages/traits/**/*.ts
content: "[Ss]pend"
subject: Code that builds a spend record from a provider response and attaches it to a result or adds it to the run's tally, as Decision/Spend.ts and Decision/Batches.ts do.
assertion: A failure to construct a spend record is propagated to the caller. No partial record is attached or tallied in its place.
purpose: A partial spend record under-counts what a request cost, and the run summary then reports the wrong amount without any error.
---
