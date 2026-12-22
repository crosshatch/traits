---
name: plural-tag-handlers
path: "**/*.{ts,tsx,mts,cts}"
content:
  - \.catchTag\(
  - \bMatch\.tag\(
subject: Handling of tagged values with catchTag or catchTags of an Effect module such as Effect, Stream or Layer, or with Match.tag or Match.tags.
assertion: Use catchTags or Match.tags with an object of handlers, even for a single tag. Use catchTag only where the module has no catchTags, as with Layer. Use Match.tag only to give two or more tags one shared handler, never for a single tag. Match.tagsExhaustive is fine.
purpose: Keep handling of tagged errors and values in one form that takes further tags without restructuring, while tags that are handled alike stay in one arm.
---

```diff
-Effect.catchTag("QuitError", () => Effect.interrupt)
+Effect.catchTags({ QuitError: () => Effect.interrupt })
```

```diff
 Match.tag("Added", "Changed", refresh),
-Match.tag("Removed", forget),
-Match.tag("Renamed", rename),
+Match.tags({ Removed: forget, Renamed: rename }),
```
