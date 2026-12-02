---
"traits": patch
---

Choose the agent that carries out a trait's prelude. Name other agents under
`preludeAgents` in `traits/config.json`, each configured as `prelude` is, and
choose one in a trait with `preludeAgent`. A trait that names no agent uses the
one under `prelude`, which has the name `default`. A trait that names an agent
that is not configured is not assessed, and the report says why. The run report
counts the prelude tasks and cost of each agent.
