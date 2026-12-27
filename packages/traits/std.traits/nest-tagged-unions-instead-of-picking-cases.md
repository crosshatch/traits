---
name: nest-tagged-unions-instead-of-picking-cases
path: "**/*.{ts,tsx,mts,cts}"
content: \.cases\.\w+
subject: Effect Schema unions built from individual `.cases` members of another tagged union, such as `S.Union([Outer.cases.A, Outer.cases.B])`, to express the subset of cases valid in one context.
assertion: Define the subset as its own Schema.TaggedUnion, and have a case of the enclosing tagged union hold it in a field. Do not assemble a subset union by picking cases out of a larger union.
purpose: Each nested union names one context and lists only the cases valid there, so narrowing on the outer tag yields that context's union directly. A case that several contexts share, such as Cancel, is declared in each, and the unions compose without guards that rebuild the subset.
---

```diff
-export const AllowanceChoice = S.TaggedUnion({ Amount: { value }, Decline: {}, Cancel: {}, Policy: { unpriced }, Clear: {} })
-const AmountPromptChoice = S.Union([AllowanceChoice.cases.Amount, AllowanceChoice.cases.Decline, AllowanceChoice.cases.Cancel])
+export const AmountChoice = S.TaggedUnion({ Fund: { value }, Decline: {}, Cancel: {} })
+export const UnpricedChoice = S.TaggedUnion({ Policy: { unpriced }, Clear: {}, Cancel: {} })
+export const PromptAnswer = S.TaggedUnion({
+  Amount: { choice: AmountChoice },
+  Unpriced: { choice: UnpricedChoice }
+})
```
