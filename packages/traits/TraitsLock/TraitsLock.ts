import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { flow, pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"
import * as String from "effect/String"

import { GitRoot } from "../Git/index.ts"
import { Digest, WorkspacePath } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"

const Rulings = S.Record(WorkspacePath, S.toType(Digest.Digest))

/** The project's lock file: the rulings given on traits from places Git does not list for the project, each kept with the digest of the definition it was given on. They are stored grouped under each directory by file name without the .trait every trait file ends in, each as y or n, for enabled or disabled, then the digest. */
export type TraitsLock = typeof TraitsLock.Type
export const TraitsLock = S.Record(
  S.String.check(
    S.isPattern(/^(?:\.|(?![A-Za-z]:)(?!(?:[\s\S]*\/)?\.{1,2}(?:\/|$))[^/\\\0]+(?:\/[^/\\\0]+)*)$/u, {
      message: 'Expected a workspace-relative directory, or "." for the workspace root.'
    })
  ),
  S.Record(
    S.String.check(S.isPattern(/^[^/\\\0]+$/u, { message: "Expected a file name." })),
    S.TemplateLiteralParser([S.Literals(["y", "n"]), ":", Digest.Digest]).annotate({
      description:
        "y when the trait is checked against and n when it was reviewed and turned down, then the digest of the definition the ruling was given on. A file whose definition has changed since is reviewed again."
    })
  )
)
  .annotate({
    description:
      "The traits enabled or disabled from places Git does not list for the project, such as submodules and ignored directories, grouped by workspace-relative directory and named without .trait, stored in traits-lock.json. Managed with traits acquired."
  })
  .pipe(
    S.decodeTo(
      S.Struct({
        /** The trait files that are checked against, by workspace-relative path, each with the digest of the definition that was enabled. */
        enabled: Rulings.annotateKey({
          description:
            "The trait files that are checked against, by workspace-relative path, each with the digest of the definition that was enabled."
        }),
        /** The trait files that were reviewed and turned down, by workspace-relative path, each with the digest of the definition that was disabled. */
        disabled: Rulings.annotateKey({
          description:
            "The trait files that were reviewed and turned down, by workspace-relative path, each with the digest of the definition that was disabled."
        })
      }),
      SchemaTransformation.transform({
        decode: (directories) => {
          const rulings = Array.flatMap(Record.toEntries(directories), ([directory, files]) =>
            Array.map(
              Record.toEntries(files),
              ([name, [ruling, , digest]]) =>
                [ruling, [`${directory === "." ? "" : `${directory}/`}${name}.trait`, digest]] as const
            )
          )
          const under = (given: "y" | "n") =>
            Record.fromEntries(Array.flatMap(rulings, ([ruling, entry]) => (ruling === given ? [entry] : [])))
          return { enabled: under("y"), disabled: under("n") }
        },
        encode: flow(
          (rulings) => [
            ...Array.map(Record.toEntries(rulings.disabled), ([file, digest]) => [file, ["n", ":", digest]] as const),
            ...Array.map(Record.toEntries(rulings.enabled), ([file, digest]) => [file, ["y", ":", digest]] as const)
          ],
          Array.sortWith(([key]) => key, Order.String),
          Array.groupBy(([file]) => (String.includes("/")(file) ? String.replace(file, /\/[^/]+$/u, "") : ".")),
          Record.map((entries) =>
            Record.fromEntries(
              Array.map(
                entries,
                ([file, ruling]) =>
                  [pipe(file, String.replace(/^.*\//u, ""), String.replace(/\.trait$/u, "")), ruling] as const
              )
            )
          ),
          Record.toEntries,
          Array.sortWith(([key]) => key, Order.String),
          Record.fromEntries
        )
      })
    )
  )

/** The rulings without those on the trait files given. */
export const withoutRulings = (files: Iterable<WorkspacePath>) => (traitsLock: TraitsLock) => {
  const dropped = new Set(files)
  return {
    enabled: Record.filter(traitsLock.enabled, (_, file) => !dropped.has(file)),
    disabled: Record.filter(traitsLock.disabled, (_, file) => !dropped.has(file))
  } satisfies TraitsLock
}

/** The rulings for the current operation. */
export class CurrentTraitsLock extends Context.Service<CurrentTraitsLock, TraitsLock>()(
  "traits/TraitsLock/TraitsLock/CurrentTraitsLock"
) {}

export const filename = "traits-lock.json"

/** Where the lock file belongs. */
export const path = Effect.gen(function* () {
  const { root } = yield* GitRoot
  return yield* Path.Path.useSync((path) => path.join(root, filename))
})

/** The rulings the lock file holds, which are none when there is no file. */
export const load = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const file = yield* path
  const content = yield* fs
    .readFileString(file)
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("{}")))
  return yield* pipe(content, JsonString.decode(TraitsLock))
}).pipe(Effect.withSpan("TraitsLock.load"))

export const layer = Layer.effect(CurrentTraitsLock, load)
