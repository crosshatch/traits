---
"traits": patch
---

Add `traits migrate`, which rewrites trait files written for traits 0.5 and
earlier in the current format without changing their wording: `requirement`
becomes `assertion`, and `applicability` is added to the end of the assertion.
Files already in the current format are left as they are, and a file that would
not fit the current format, such as one with a field that is too long, is
reported and left as it was. `--dry` prints what would change.
