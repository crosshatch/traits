import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { GitFiles, GitSubmodule } from "../Git/index.ts"
import { WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsLock } from "../TraitsLock/index.ts"

/** How far a submodule that holds traits with rulings is behind the branch of its remote that it follows. */
export type OutdatedSubmodule = typeof OutdatedSubmodule.Type
export const OutdatedSubmodule = S.Struct({
  submodule: WorkspacePath,
  branch: S.String.annotateKey({ description: "The remote branch the submodule follows, such as origin/main." }),
  commits: S.Natural.annotateKey({ description: "The commits on that branch that the checkout lacks." }),
  traits: S.Natural.annotateKey({ description: "The trait files those commits add, change or remove." })
})

/**
 * The submodules holding traits with rulings that are behind the branch they follow, after fetching each. That is the
 * branch .gitmodules names for the submodule, and the default branch of its remote otherwise. Nothing is checked out,
 * so what is checked against stays as the project records it. A submodule that is not checked out, cannot be fetched
 * within five seconds, or whose branch is not known is left out.
 */
export const outdated = Effect.gen(function* () {
  const { enabled, disabled } = yield* CurrentTraitsLock
  const { submodules } = yield* GitFiles.CurrentListing
  const recorded = [...Record.keys(enabled), ...Record.keys(disabled)]
  return yield* Effect.forEach(
    Array.filter(submodules, (submodule) => Array.some(recorded, String.startsWith(`${submodule}/`))),
    (submodule) =>
      Effect.gen(function* () {
        yield* GitSubmodule.checked(submodule, ["fetch", "--quiet", "origin"])
        const followed = yield* GitSubmodule.branch(submodule)
        const branch =
          followed === undefined
            ? yield* GitSubmodule.checked(submodule, ["rev-parse", "--abbrev-ref", "origin/HEAD"])
            : `origin/${followed}`
        const commits = yield* GitSubmodule.checked(submodule, ["rev-list", `HEAD..${branch}`])
        if (String.isEmpty(commits)) {
          return Option.none()
        }
        return yield* GitSubmodule.checked(submodule, ["diff", "--name-only", `HEAD...${branch}`]).pipe(
          Effect.map((changed) =>
            Option.some({
              submodule,
              branch,
              commits: String.split(commits, "\n").length,
              traits: pipe(
                String.split(changed, "\n"),
                Array.filter((file) => Trait.TraitLocation.isFile(`${submodule}/${file}`))
              ).length
            } satisfies OutdatedSubmodule)
          )
        )
      }).pipe(
        Effect.timeout("5 seconds"),
        Effect.orElseSucceed(() => Option.none())
      ),
    { concurrency: 4 }
  ).pipe(Effect.map(Array.getSomes))
}).pipe(Effect.withSpan("Acquisition.outdated"))
