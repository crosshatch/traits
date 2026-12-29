---
"traits": minor
---

The CLI no longer edits code or traits. `traits check` loses `--fix-violations`,
`--fix-uncertain` and `--loop`, `traits tensions` loses `--resolve`, and
`traits acquired review` is removed: your agent reviews acquired traits with you
through the `acquire` tool, while `traits acquired status`, `enable`, `disable`
and `verify` stay. To have findings fixed, traits sharpened or tensions
resolved, ask your own agent, connected to the Traits MCP server, which makes
each change to a trait with your approval. `traits check --review` stays.

The configured `agent` now only reads, for preludes and `--review`. A custom
command is `command`, `args` and `timeout`: `read` and `edit` are removed, so
move the `read` arguments to the end of `args`. The `grok` and `copilot` presets
are removed; configure either as a custom command.
