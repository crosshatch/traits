---
name: match-for-multi-branch-conditionals
path: "**/*.{ts,tsx,mts,cts}"
content: \?[\s\S]*\?
subject:
  Nested or chained ternary expressions selecting among three or more outcomes
  in TypeScript code using Effect. Exclude simple two-way ternaries, separate
  independent ternaries and conditional types.
assertion:
  Use Effect Match for these branches. Preserve branch precedence and the
  fallback value.
purpose: Make each condition and its result easy to read in evaluation order.
---
