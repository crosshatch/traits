---
"traits": patch
---

The MCP `check` tool's reply carries `next`, with one short step for each of
suspicions, contradictions and incomplete checks that its report holds. The step
for suspicions tells the agent to fix or dismiss them and check again. After the
first check of a session it names the files whose suspicions are new, so the
agent is not sent after ones reported before. The `dismiss` tool's reply carries
`next` for stale, duplicate and unreadable rejections. The `acquire` tool's
reply names its steps `next` too, in place of `instructions`, and returns the
candidate trait as `analysis`. The descriptions of `check`, `dismiss` and
`acquire` no longer repeat these steps.

The tool definitions the MCP server sends are about 60% smaller: schemas that
several tools repeat, such as a trait definition, are now defined once and
referenced, and the `evolve` and `proposeTraits` descriptions no longer restate
their parameters. `traits.schema.json` shares its glob pattern definition the
same way.
