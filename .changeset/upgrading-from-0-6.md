---
"traits": minor
---

Upgrading from 0.6 needs changes to the project. `docs/SETUP.md` has the steps
under "Coming from an earlier release", written so that a coding agent can
follow them.

- Traits needs Node.js 26 or later and Git 2.36 or later. On an older Node.js
  the command says so and exits with 3.
- The MCP server starts with `traits mcp`. A bare `traits` no longer starts it,
  so update the command in each harness's MCP configuration.
- The MCP tools `check_traits` and `derive_trait` are replaced by `check`,
  `reflect` and `proposeTraits`. Remove copies of the `traits` skill that name
  the old tools.
- Configuration moves from `traits.ts` to `traits.json`.
- Decisions are kept in `traits.sqlite` at the root of the main checkout instead
  of `.agents/traits/traits.sqlite`. Add `/traits.sqlite` and `/traits.sqlite-*`
  to the root `.gitignore`.
