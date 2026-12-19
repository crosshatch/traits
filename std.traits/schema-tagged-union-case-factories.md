---
name: schema-tagged-union-case-factories
path: "**/*.{ts,tsx,mts,cts}"
subject: "Literals and factories creating decoded members of Effect Schema tagged unions with .cases, including expected test values and aliased factories. Exclude _tag reads and matches, Option/Result/Exit/Cause constructors, standalone tagged classes or errors, type-only unions (including Data.TaggedEnum), encoded values and transformation decode outputs. Exclude all S.decode*, S.is and S.validate* inputs, including nested objects, invalid fixtures and runtime-selected tags."
assertion: 'Construct decoded instances of Effect Schema tagged unions with their case-specific factories, not manually tagged object literals: Union.cases.Fail.make({ reason }), not { _tag: "Fail", reason }. This applies to values used as the decoded type, such as results returned from domain code and expected values compared in test assertions.'
purpose: Keep tagged-union construction aligned with the schema's case definitions and validation behavior.
---

```diff
-const outcome = { _tag: "Fail", reason }
+const outcome = Outcome.cases.Fail.make({ reason })
```

In scope (violation): an expected decoded value in a test assertion.

```diff
-expect(Report.problems(report)).toEqual([{ _tag: "Enrichment", trait: 0, module }])
+expect(Report.problems(report)).toEqual([Report.Problem.cases.Enrichment.make({ trait: 0, module })])
```

Out of scope: the Encoded side returned from a schema transformation.

```ts
decode: (text): typeof ModelSelection.Encoded => ({ _tag: "Custom", path: text })
```

Out of scope: decoder or validator inputs, including deliberately invalid fixtures.

```ts
expect(S.is(Report.Report)(reportWith({ _tag: "NotSegmented" }, trait))).toBe(false)
const report = yield* decode({ ...base, changes: [{ _tag: "Ignored", reason: "Generated." }] })
```

Out of scope: an object whose tag is chosen at runtime and then decoded.

```ts
pipe({ _tag: segment._tag, change, segment }, S.decodeUnknownEffect(Input))
```
