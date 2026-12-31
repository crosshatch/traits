---
"traits": patch
---

Before the decision model is asked anything, a check verifies its setup: that
`traits.json` can be read and is valid, that the environment holds the
credentials of the decision model's provider, that the local database can be
opened and that every trait file is valid. The credentials are `OPENAI_API_KEY`
for `openai`, `OPENROUTER_API_KEY` for `openrouter`, and `CLOUDFLARE_ACCOUNT_ID`
with `CLOUDFLARE_API_TOKEN` for `cloudflare`. When something is wrong,
`traits check` exits with 3 and says what to fix, naming the JSON Schema or the
variables involved, so that an agent can fix the setup. The MCP server reports
the same problems in its instructions when it starts.
