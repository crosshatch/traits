---
"traits": patch
---

Evaluation now asks the decision model about several segments at once and
re-asks per segment only for the traits that look violated, which cuts input
tokens substantially on large workspaces. Requests are sized to the model's
limits and split automatically when a provider rejects one.
