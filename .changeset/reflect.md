---
"traits": patch
---

Traits are adopted through three MCP tools. `reflect` screens a summary of each
message for a lasting preference, compares it with every existing trait and
returns the ones it may repeat, contradict or refine, with instructions for the
calling agent to draft the change from the conversation.

`proposeTraits` takes one to four drafted changes. A new trait has only `after`,
with a `directory`. A change to existing traits lists the trait files it
replaces in `before` and their complete replacements in `after`, so a proposal
can revise, merge, split or remove traits as well as add one. Each trait a
change would write is compared with every trait the change keeps. A change in
tension is not put to you yet: the result lists the tensions, and the agent
passes the change back as `{ change, alternatives }` with one to three
alternatives that settle them. You then decide on each change separately in one
MCP form, picking an alternative, keeping both traits or skipping. Clients
without form support ask directly, and `"elicitation": "client"` in
`traits.json` always uses the agent's question UI.

`evolve` saves an approved change, given unchanged with its `reason`, the
`expected` file versions and the `dismissals` for pairs you chose to keep. It
rejects the change if a file changed since it was proposed. Agents that Traits
starts do not see these tools.
