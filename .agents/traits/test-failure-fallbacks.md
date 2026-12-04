---
name: test-failure-fallbacks
subject: Code that catches, recovers from, or degrades gracefully on failures so
  a process or operation keeps working, such as startup checks that report a
  notice instead of crashing. Does not apply to plain error propagation or
  trivial mapping with no behavioral fallback.
assertion: Each such fallback must be exercised by at least one test that forces
  its failure path and asserts the recovered behavior, so removing the fallback
  makes a test fail. Tests that only take the success path do not cover it.
purpose: Fallbacks often exist to fix a crash or outage; without a test that
  triggers them, a later refactor can silently drop one and reintroduce the
  original failure.
---
Prefer portable, deterministic triggers (for example, a directory where a file is expected, or a dangling symlink) over permission tricks like chmod 000, which are ineffective as root and on Windows. Verify the test by temporarily removing the fallback and confirming the test fails.

Example: review feedback noted that every server-initialization fixture took the success path, so dropping a `catchCause` around a startup check would let an unreadable directory stop the server from starting again.