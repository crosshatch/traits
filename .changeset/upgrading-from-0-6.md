---
"traits": minor
---

Upgrading from 0.6 needs changes to the project. `SETUP.md`, which ships in the
package, has the steps under "Coming from an earlier release", written so that a
coding agent can follow them. When `traits.json` is missing, the setup message
points the agent to that guide.

- Traits needs Node.js 26 or later and Git 2.36 or later. On an older Node.js
  the command says so and exits with 3.
- The MCP server starts with `traits mcp`. A bare `traits` no longer starts it,
  so update the command in each harness's MCP configuration.
- The MCP tools `check_traits` and `derive_trait` are replaced by `check`,
  `reflect` and `proposeTraits`. Remove copies of the `traits` skill that name
  the old tools.
- Configuration moves from `traits.ts` to `traits.json`. The decision model is
  named as `provider/model`, with `openai`, `openrouter` or `cloudflare` as the
  provider.
- In each trait, `requirement` becomes `assertion` and `applicability` is
  removed. A trait is limited to some files with `path` and `content` filters,
  and can have an agent gather context before it is checked with `prelude`.
- Decisions are kept in `traits.sqlite` at the root of the main checkout instead
  of `.agents/traits/traits.sqlite`. Add `/traits.sqlite` and `/traits.sqlite-*`
  to the root `.gitignore`. The earlier database is not migrated.
- The `traits run` and `traits reflection` commands are removed, and the package
  no longer exports a library API.
- `effect` and `@effect/platform-node` are regular dependencies instead of
  peers, so the `traits` command starts when run through `npx`, `pnpm dlx` or a
  global install, and installs beside any version of Effect the project uses.
