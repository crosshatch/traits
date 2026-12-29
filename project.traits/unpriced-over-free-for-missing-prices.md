---
name: unpriced-over-free-for-missing-prices
path: packages/traits/**/*.ts
content:
  - "[Cc]ost\\b"
  - "[Pp]rice"
  - "[Uu]npriced"
subject: Converting the charge a provider reports for a request to a spend record, as Money.reportedCost and Allowance/Spend.ts do. Exclude reads of persisted usage.
assertion: "A missing or malformed price makes the request unpriced. It is never recorded as a cost of zero: only an explicit zero is free. A valid charge is kept."
purpose: A missing price recorded as free hides real charges from the allowance, so spending goes on past the limit without any warning.
---
