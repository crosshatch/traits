import { Array, flow, Order, pipe, Record, Schema as S, SchemaTransformation, String } from "effect"

import { Digest, WorkspacePath } from "../schema/index.ts"

const Rulings = S.Record(WorkspacePath, S.toType(Digest.Digest))

/** The rulings given on traits from places Git does not list for the project, each kept with the digest of the definition it was given on. They are stored grouped under each directory by file name without the .md every trait file ends in, each as y or n, for enabled or disabled, then the digest. */
export type InheritanceConfig = typeof InheritanceConfig.Type
export const InheritanceConfig = S.Record(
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
      "The traits enabled or disabled from places Git does not list for the project, such as submodules and ignored directories, grouped by workspace-relative directory and named without .md. Managed with traits inheritance."
  })
  .pipe(
    S.decodeTo(
      S.Struct({
        /** The trait files that are checked against, by workspace-relative path, each with the digest of the definition that was enabled. */
        enabled: Rulings,
        /** The trait files that were reviewed and turned down, by workspace-relative path, each with the digest of the definition that was disabled. */
        disabled: Rulings
      }),
      SchemaTransformation.transform({
        decode: (directories) => {
          const rulings = Array.flatMap(Record.toEntries(directories), ([directory, files]) =>
            Array.map(
              Record.toEntries(files),
              ([name, [ruling, , digest]]) =>
                [ruling, [`${directory === "." ? "" : `${directory}/`}${name}.md`, digest]] as const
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
                  [pipe(file, String.replace(/^.*\//u, ""), String.replace(/\.md$/u, "")), ruling] as const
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
export const withoutRulings = (files: Iterable<WorkspacePath>) => (inheritanceConfig: InheritanceConfig) => {
  const dropped = new Set(files)
  return {
    enabled: Record.filter(inheritanceConfig.enabled, (_, file) => !dropped.has(file)),
    disabled: Record.filter(inheritanceConfig.disabled, (_, file) => !dropped.has(file))
  } satisfies InheritanceConfig
}
