---
"traits": patch
---

- `traits check` exits with 1 when traits contradict each other, since it leaves
  those traits unchecked.
- `traits telemetry status`, `enable` and `disable` work outside a Git
  repository.
- The MCP server exits when its client disconnects, even during a tool call.
- `evolve` and `proposeTraits` reject unknown fields instead of dropping them,
  and child agent sessions no longer see `evolve`.
- A pattern ending in `/`, such as `src/`, in `include`, `exclude` or a trait's
  `path` matches everything under that directory.
- On Windows, the configured agent is found on `Path`.
- The message for a store with an outdated schema says to turn foreign keys off
  before migrating, which keeps the rows of `segments`.
- The npm package includes its README.
