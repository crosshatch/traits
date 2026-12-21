---
name: transport-independent-domain-logic
path: "**/*.{ts,tsx}"
subject:
  Domain functions and their input schemas alongside transport adapters such as
  MCP tools, CLI commands or HTTP handlers. Exclude workspace-only maintenance
  commands that implement no library domain behavior, such as cleaning build
  artifacts.
assertion:
  Domain functions and their input schemas are defined in a domain module that
  doesn't depend on any transport. They are not defined inside a transport
  adapter module, and their parameter or return types are not derived from a
  transport definition (for example `typeof Tool.parametersSchema.Type`, a CLI
  flag schema or an HTTP route payload). The adapter imports the domain function
  and schema, then translates between its wire format and the domain types.
  Domain logic can stay in the adapter only when it is trivial glue that exists
  purely to translate the transport's request or response.
purpose:
  Keep core behavior reusable across MCP, CLI, GitHub Action and other entry
  points, and keep it testable without a transport. Renaming or reshaping a
  tool, command or route should not ripple into domain code.
---

Example: screening feedback for a reusable convention belongs in a top-level
`Evolution` module, not in the `Reflect` MCP tool.

```diff
-// Mcp/Reflect.ts
-export const screen = Effect.fn("Reflect.screen")(function* (value: typeof Reflect.parametersSchema.Type) {
+// Evolution/screen.ts
+export const ScreenInput = S.Struct({ insight: S.String })
+export const screen = Effect.fn("Evolution.screen")(function* (value: typeof ScreenInput.Type) {
```

```diff
 // Mcp/Reflect.ts
-  parameters: S.Struct({ insight: S.String }),
+  parameters: Evolution.ScreenInput,
```
