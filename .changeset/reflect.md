---
"traits": patch
---

Traits are adopted through three MCP tools. `reflect` screens a summary of each
message for a lasting preference, compares it with every existing trait and
returns up to ten that it may repeat, contradict or refine, with the steps for
the calling agent to draft the change from the conversation in `next`. The agent
calls it alongside the first step of its work and mentions it only when there is
a trait to propose or something needs your attention.

`proposeTraits` takes one to four drafted changes. A new trait has only `after`,
with a `directory`. A change to existing traits lists the trait files it
replaces in `before` and their complete replacements in `after`, so a proposal
can revise, merge, split or remove traits as well as add one. Each trait a
change would write is compared with every trait the change keeps. A change in
tension is not put to you yet: the result lists the tensions, and the agent
passes the change back as `{ change, alternatives }` with one to three
alternatives that settle them. You then decide on each change separately,
picking an alternative, keeping both traits or skipping. The agent asks with its
question UI, and `"elicitation": "form"` in `traits.json` asks in one MCP form
where the client supports them. A proposal that would save a trait in a
directory Git ignores, such as `node_modules`, is refused before you are asked.

`evolve` saves an approved change, given unchanged with its `reason`, the
`expected` file versions and the `dismissals` for pairs you chose to keep. It
rejects the change if a file changed since it was proposed. Agents that Traits
starts do not see these tools.
