---
"traits": patch
---

`evaluate` also checks, before the model is asked anything, that the environment
holds the credentials of the decision model's provider: `OPENAI_API_KEY` for
`openai`, `OPENROUTER_API_KEY` for `openrouter`, and `CLOUDFLARE_ACCOUNT_ID`
with `CLOUDFLARE_API_TOKEN` for `cloudflare`. When any is unset it exits with 3
and names them.
