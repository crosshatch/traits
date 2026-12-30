---
"traits": patch
---

The MCP `check` tool's reply carries `next`, with one short step for each of
suspicions, contradictions and incomplete checks that its report holds. The step
for suspicions tells the agent to fix or dismiss them and check again. The
`dismiss` tool's reply carries `next` for stale IDs. The `acquire` tool's reply
names its steps `next` too, in place of `instructions`, and returns the
candidate trait as `analysis`. The descriptions of `check`, `dismiss` and
`acquire` no longer repeat these steps.

The tool definitions the MCP server sends are about 60% smaller: schemas that
several tools repeat, such as a trait definition, are now defined once and
referenced, and the `evolve` and `proposeTraits` descriptions no longer restate
their parameters. `traits.schema.json` shares its glob pattern definition the
same way.

A `check` reply puts `warning` and `next` before `report`, and keeps the report
within 32,000 characters unless `verbose` is set, since agent clients withhold
or cut the middle of a long reply. A longer report lists the files with the most
certain suspicions and leaves out the uncertain matches, and `warning` says so.
