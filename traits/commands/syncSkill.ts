import { Array, Console, Effect, Option, Path } from "effect"
import { Command } from "effect/cli"

import * as Skill from "../_util/Skill.ts"
import * as ProjectPaths from "../ProjectPaths.ts"

export const syncSkill = Command.make(
  "sync-skill",
  {},
  Effect.fnUntraced(function* () {
    const path = yield* Path.Path
    const { projectRoot } = yield* ProjectPaths.ProjectPaths
    const updated = yield* Skill.sync(projectRoot)
    if (Option.isNone(updated)) return yield* Console.error("The installed Traits package does not include a skill.")
    if (!Array.isReadonlyArrayNonEmpty(updated.value)) return yield* Console.log("Installed skills are current.")
    for (const file of updated.value) yield* Console.log(`updated ${path.relative(projectRoot, file)}`)
    yield* Console.log("Reload skills if your agent caches them.")
  }, Effect.provide(ProjectPaths.layer))
).pipe(Command.withDescription("Replace stale installed Traits skills with the copy packaged in this version"))
