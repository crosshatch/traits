---
"traits": patch
---

Ask subject questions in fewer, shorter requests. A request now holds up to 128
subject questions instead of 50, the most the OpenRouter decisions endpoint
accepts, so a segment is sent fewer times, and what a subject answer either way
means is said once in the task rather than with every question. Both are set
under `subjectRequests` in `traits/config.json`: `questionsPerRequest` (1 to
128, 128 when omitted) and `criteria` (`once` when omitted, or `everyQuestion`).
The new wording asks every subject question again once; set
`{ "questionsPerRequest": 50, "criteria": "everyQuestion" }` to ask as before
and keep the answers already remembered. Assertion questions are unchanged.
