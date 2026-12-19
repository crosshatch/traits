---
"traits": patch
---

Evaluation now fails with a message saying what to fix when the decision model's
provider turns every request away: the account is out of credits, the
credentials are rejected, or the provider does not serve the configured model.
The message names the environment variables or the configuration key involved,
quotes what the provider said, and tells an agent what to ask the user for. The
command exits with 3, and checks that finished before the failure stay in the
state. A check the provider rate limited, or whose request it rejected outright,
is now reported as incomplete for that reason, rather than as an unavailable
model.
