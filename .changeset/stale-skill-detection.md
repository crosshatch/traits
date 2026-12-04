---
"traits": patch
---

Detect stale Traits skills at startup. The MCP server compares the skill in
`.agents/skills`, `.claude/skills`, and `.opencode/skills` with the skill
packaged in the installed Traits version. When a copy differs, the server
instructions ask the agent to replace it with the packaged file. The skill is
now marked `<!-- DO NOT EDIT BY HAND -->`.
