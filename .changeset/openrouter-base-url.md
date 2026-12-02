---
"traits": patch
---

Send OpenRouter requests to another service. When `OPENROUTER_BASE_URL` is set,
in the environment or in `.env`, a workspace whose decision model has the
`openrouter` provider asks that service for decisions instead of OpenRouter, so
a local or self-hosted service that answers as OpenRouter's Decisions API does
can be used. Decisions are asked for at `alpha/decisions` beside the URL's
trailing `/v1`: `http://127.0.0.1:8080/v1` is asked at
`http://127.0.0.1:8080/alpha/decisions`. When it is not set, requests go to
OpenRouter as before. A service that reports no `usage.cost` leaves
`--stop-after-cost` with no cost to go by, so the run stops asking, as it does
for any provider; one that is free can report a cost of `0`.
