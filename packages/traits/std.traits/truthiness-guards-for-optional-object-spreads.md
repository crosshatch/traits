---
name: truthiness-guards-for-optional-object-spreads
path: "**/*.{ts,tsx,mts,cts}"
content: \.\.\.\(\s*[\w$.?]+\s*!==?\s*(?:undefined|null)\s*&&
subject:
  Conditional object spreads that leave out an optional property when its value
  is absent.
assertion:
  If a value is either an object or undefined (or null), the spread guards it
  with truthiness, as in `...(x && { x })`, and not with an explicit comparison
  such as `...(x !== undefined && { x })`. Keep the explicit check when a value
  that is present could still be falsy, for example a number, boolean, string or
  bigint, because 0, false, "" or 0n would otherwise be dropped.
purpose:
  Leave out absent optional properties concisely without losing falsy values
  that are actually present.
---

Here `prompt` and `inconclusive` are objects or undefined:

```diff
-          ...(prompt !== undefined && { prompt }),
+          ...(prompt && { prompt }),
```

Keep the explicit check when a falsy value is valid:

```ts
...(limit !== undefined && { limit }),
```
