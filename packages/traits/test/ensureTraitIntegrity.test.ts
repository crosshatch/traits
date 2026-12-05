import { NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path } from "effect"

import * as Git from "../Git/Git.ts"
import { ensureTraitIntegrity } from "../Integrity/ensureTraitIntegrity.ts"
import * as Repository from "../Repository.ts"

interface Fields {
  readonly purpose?: string
  readonly from?: ReadonlyArray<string>
  readonly because?: string
  readonly revision?: string
  readonly retired?: string
}

const trait = (name: string, fields: Fields = {}) => {
  const lines = [
    `name: ${name}`,
    `purpose: ${fields.purpose ?? `Keeps ${name} in check.`}`,
    ...(fields.from === undefined
      ? []
      : [
          "lineage:",
          `  from: [${Array.join(fields.from, ", ")}]`,
          `  because: ${fields.because ?? `It takes part of ${Array.join(fields.from, ", ")}.`}`
        ]),
    ...(fields.revision === undefined ? [] : [`revision: ${fields.revision}`]),
    ...(fields.retired === undefined ? [] : [`retired: ${fields.retired}`])
  ]
  return `---\n${Array.join(lines, "\n")}\n---\n`
}

const workspace = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const cwd = yield* fs.makeTempDirectoryScoped()
  yield* fs.makeDirectory(path.join(cwd, "traits", "retired"), { recursive: true })
  const write = (file: string, content: string) => fs.writeFileString(path.join(cwd, "traits", file), content)
  const remove = (file: string) => fs.remove(path.join(cwd, "traits", file))
  const repository = Repository.layer(cwd)
  const run = (...args: ReadonlyArray<string>) => Git.run(args).pipe(Effect.provide(repository))
  const commit = Effect.fnUntraced(function* (message: string) {
    yield* run("add", "-A")
    yield* run("commit", "-q", "-m", message)
  })
  yield* run("init", "-q", "-b", "main")
  yield* run("config", "user.email", "test@example.com")
  yield* run("config", "user.name", "Test")
  yield* run("config", "commit.gpgsign", "false")
  const check = (base?: string) => ensureTraitIntegrity({ directory: "traits", base }).pipe(Effect.provide(repository))
  const problems = (base?: string) =>
    check(base).pipe(
      Effect.flip,
      Effect.map((error) => (error._tag === "TraitIntegrityError" ? error.problems : [error.message]))
    )
  return { write, remove, commit, run, check, problems }
})

describe("checking traits", () => {
  it.layer(NodeServices.layer)((it) => {
    it.effect("accepts a split, a retirement, and a revision that says why", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("style.md", trait("style"))
          yield* ws.write("legacy.md", trait("legacy"))
          yield* ws.write("tests.md", trait("tests"))
          yield* ws.write("config.json", "{}")
          yield* ws.commit("init")
          yield* ws.remove("style.md")
          yield* ws.write("layout.md", trait("layout", { from: ["style"] }))
          yield* ws.write("spacing.md", trait("spacing", { from: ["style"] }))
          yield* ws.remove("legacy.md")
          yield* ws.write("retired/legacy.md", trait("legacy", { retired: "The runner checks this itself now." }))
          yield* ws.write(
            "tests.md",
            trait("tests", { purpose: "Keeps tests honest.", revision: "It read as style advice." })
          )
          const counts = yield* ws.check()
          expect(counts).toStrictEqual({ active: 3, retired: 1 })
        })
      )
    )

    it.effect("refuses a revision that keeps the last one's reason, but not one that only reformats", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("tests.md", trait("tests", { revision: "First." }))
          yield* ws.write("style.md", trait("style"))
          yield* ws.write("naming.md", trait("naming"))
          yield* ws.commit("init")
          yield* ws.write("tests.md", trait("tests", { purpose: "Keeps tests honest.", revision: "First." }))
          yield* ws.write("naming.md", trait("naming", { purpose: "Keeps names plain." }))
          yield* ws.write("style.md", `${trait("style")}\n`)
          const found = yield* ws.problems()
          expect(found).toStrictEqual([
            "traits/naming.md: it was revised, so say why in its revision.",
            "traits/tests.md: it was revised, so say why in its revision."
          ])
          yield* ws.write("tests.md", trait("tests", { purpose: "Keeps tests honest.", revision: "Second." }))
          yield* ws.write("naming.md", trait("naming", { purpose: "Keeps names plain.", revision: "First." }))
          const counts = yield* ws.check()
          expect(counts).toStrictEqual({ active: 3, retired: 0 })
        })
      )
    )

    it.effect("accepts rewording the last revision's reason alone", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("tests.md", trait("tests", { revision: "Frist." }))
          yield* ws.commit("init")
          yield* ws.write("tests.md", trait("tests", { revision: "First." }))
          const counts = yield* ws.check()
          expect(counts).toStrictEqual({ active: 1, retired: 0 })
        })
      )
    )

    it.effect("refuses a revision of the body alone that does not say why", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("tests.md", `${trait("tests")}An example.\n`)
          yield* ws.commit("init")
          yield* ws.write("tests.md", `${trait("tests")}Another example.\n`)
          const found = yield* ws.problems()
          expect(found).toStrictEqual(["traits/tests.md: it was revised, so say why in its revision."])
          yield* ws.write("tests.md", `${trait("tests", { revision: "The example misled." })}Another example.\n`)
          const counts = yield* ws.check()
          expect(counts).toStrictEqual({ active: 1, retired: 0 })
        })
      )
    )

    it.effect("takes a new lineage as the reason for a trait's revision", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("a.md", trait("a"))
          yield* ws.write("b.md", trait("b"))
          yield* ws.commit("init")
          yield* ws.remove("b.md")
          yield* ws.write("a.md", trait("a", { purpose: "Keeps a and b in check.", from: ["b"] }))
          yield* ws.write("retired/b.md", trait("b", { retired: "Merged into a." }))
          const counts = yield* ws.check()
          expect(counts).toStrictEqual({ active: 1, retired: 1 })
        })
      )
    )

    it.effect("keeps a retired name reserved, and requires a reason to retire", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("legacy.md", trait("legacy"))
          yield* ws.commit("init")
          yield* ws.write("retired/legacy.md", trait("legacy", { retired: "Superseded." }))
          yield* ws.write("retired/old.md", trait("old"))
          const found = yield* ws.problems()
          expect(found).toHaveLength(2)
          expect(found[0]).toBe('traits/retired/old.md: Missing key\n  at ["retired"]')
          expect(found[1]).toBe(
            "traits/retired/legacy.md: legacy is retired, so its name stays reserved and no trait in force may take it."
          )
        })
      )
    )

    it.effect("reports files that do not parse or are misnamed, and lineages from traits that never were", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("style.md", trait("style"))
          yield* ws.commit("init")
          yield* ws.write("broken.md", "no frontmatter\n")
          yield* ws.write("misnamed.md", trait("named-otherwise"))
          yield* ws.write("layout.md", trait("layout", { from: ["styel"] }))
          const found = yield* ws.problems()
          expect(found).toStrictEqual([
            "traits/broken.md: Document must start with YAML frontmatter",
            "traits/misnamed.md: the trait is named named-otherwise, so its file must be named-otherwise.md.",
            "traits/layout.md: it descends from styel, which is not a trait and never was one."
          ])
        })
      )
    )

    it.effect("refuses descending from a trait added and removed on the branch, naming what to descend from", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const ws = yield* workspace
          yield* ws.write("a.md", trait("a"))
          yield* ws.write("other.md", trait("other"))
          yield* ws.commit("init")
          yield* ws.run("checkout", "-q", "-b", "change")
          yield* ws.remove("a.md")
          yield* ws.write("b.md", trait("b", { from: ["a"] }))
          yield* ws.commit("a to b")
          yield* ws.remove("b.md")
          yield* ws.write("b-two.md", trait("b-two", { from: ["b", "other"] }))
          yield* ws.commit("b to b-two")
          yield* ws.remove("b-two.md")
          yield* ws.write("c.md", trait("c", { from: ["b"] }))
          yield* ws.write("d.md", trait("d", { from: ["b-two"] }))
          yield* ws.commit("b to c, b-two to d")

          // On the branch itself, every trait it descends from is in its history.
          const onBranch = yield* ws.check()
          expect(onBranch).toStrictEqual({ active: 3, retired: 0 })

          const lost = "which was added and removed in this change and will not exist once it merges"
          const found = yield* ws.problems("main")
          expect(found).toStrictEqual([
            `traits/c.md: it descends from b, ${lost}; descend from a instead.`,
            `traits/d.md: it descends from b-two, ${lost}; descend from a, other instead.`
          ])

          yield* ws.write("c.md", trait("c", { from: ["a"] }))
          yield* ws.write("d.md", trait("d", { from: ["a", "other"] }))
          const fixed = yield* ws.check("main")
          expect(fixed).toStrictEqual({ active: 3, retired: 0 })
        })
      )
    )
  })
})
