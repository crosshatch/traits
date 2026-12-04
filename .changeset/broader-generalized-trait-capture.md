---
"traits": patch
---

Capture more trait opportunities and keep proposals reusable. Agents are now
told to review every user message before the final response, including
preferences stated in passing within task requests, policy-setting answers,
rejected or rewritten output, repeated feedback, and review comments, in any
domain. `check_traits` results and post-save instructions repeat this reminder.
`derive_trait` now checks that a proposal applies beyond the exchange it came
from and returns `TooSpecific` with generalization guidance when it does not.
