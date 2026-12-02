import { NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path, pipe, Random, Schema as S, String } from "effect"
import { Command } from "effect/cli"
import { Digest } from "effect/crypto"
import { TestConsole } from "effect/testing"

import { scopes } from "../Cli/commands/scopes.ts"
import { LocalWorkspaceTraitCollection } from "../local/index.ts"
import type { Trait } from "../Trait/Trait.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import { fingerprintOf, type ProvisionalScopes, standingOf } from "../Trait/TraitScope.ts"
import { TraitSubject } from "../Trait/TraitSubject.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { configText, git, localPaths } from "./_localWorkspace.ts"
import { answer, half, trait, workspace } from "./_memoryWorkspace.ts"

const scoped = trait({
  name: "always-brace",
  subject: "TypeScript if statements.",
  match: "src/**/*.ts",
  assertion: "Every if body has braces."
})

/** The trait with generated match patterns, certified for it as it is, or for a trait with another subject. */
const generated = Effect.fn("generated")(function* (certified: "none" | "current" | "outdated") {
  if (certified === "none") {
    return { ...scoped, scope: { origin: "generated" } } satisfies Trait
  }
  const fingerprint = yield* fingerprintOf(
    certified === "current" ? scoped : { ...scoped, subject: TraitSubject.make("Other statements.") }
  )
  return {
    ...scoped,
    scope: { origin: "generated", certified: { by: "Reviewer", at: "2026-12-01T00:00:00.000Z", fingerprint } }
  } satisfies Trait
})

describe("a trait's scope", () => {
  it.effect("is read from a trait file, and reads back as it was written", () =>
    Effect.gen(function* () {
      const lines = [
        "---",
        "name: a-trait",
        "match: src/**/*.ts",
        "scope:",
        "  origin: generated",
        "  evidence: [src/a.ts]",
        "  certified:",
        "    by: Reviewer",
        "    at: 2026-12-01T00:00:00.000Z",
        `    fingerprint: ${String.repeat(64)("a")}`,
        "purpose: Why.",
        "---",
        ""
      ]
      const text = Array.join(lines, "\n")
      const parsed = yield* TraitFile.parse(text)
      expect(parsed.scope).toEqual({
        origin: "generated",
        evidence: ["src/a.ts"],
        certified: { by: "Reviewer", at: "2026-12-01T00:00:00.000Z", fingerprint: String.repeat(64)("a") }
      })
      const again = yield* TraitFile.parse(TraitFile.serialize(parsed))
      expect(again).toEqual(parsed)
    })
  )

  it.effect("is trusted when a person wrote the patterns, or certified them for the trait as it is", () =>
    Effect.gen(function* () {
      const authored: Trait = { ...scoped, scope: { origin: "authored" } }
      const standings = yield* Effect.forEach(
        [
          Effect.succeed(scoped),
          Effect.succeed(authored),
          generated("none"),
          generated("current"),
          generated("outdated")
        ],
        (made) => Effect.flatMap(made, standingOf),
        { concurrency: 1 }
      )
      expect(standings).toEqual(["Authored", "Authored", "Uncertified", "Certified", "Stale"])
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )

  it.effect("stays certified when only the trait's purpose or body changes, which do not decide where it applies", () =>
    Effect.gen(function* () {
      const certified = yield* generated("current")
      const edited = pipe(TraitFile.serialize(certified), String.replace("Why it matters.", "Why it matters most."))
      const changed = yield* TraitFile.parse(`${edited}\nAn example.\n`)
      const standing = yield* standingOf(changed)
      expect(standing).toBe("Certified")
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )
})

describe("a run with generated match patterns", () => {
  const files = { "src/a.ts": "if (x) y() // BAD", "lib/b.ts": "if (x) { y() }", "README.md": "# Title" }

  const checkedFiles = Effect.fn("checkedFiles")(function* (
    certified: "none" | "current" | "outdated",
    provisionalScopes?: ProvisionalScopes
  ) {
    const own = yield* generated(certified)
    const { layer, project } = yield* workspace({ files, own: [own], answer })
    const report = yield* TraitRun.run({ files: project, selections: [], threshold: half, provisionalScopes }).pipe(
      Effect.provide(layer)
    )
    const encoded = yield* S.encodeEffect(TraitRun.Report)(report)
    return {
      checked: Array.flatMap(report.files, ({ checks, file }) => (Array.isReadonlyArrayNonEmpty(checks) ? [file] : [])),
      audit: report.audit,
      printed: TraitRun.format(encoded)
    }
  })

  it.effect("leaves files out only once the patterns are certified for the trait as it is", () =>
    Effect.gen(function* () {
      expect((yield* checkedFiles("current")).checked).toEqual(["src/a.ts"])
      expect((yield* checkedFiles("none")).checked).toEqual(["src/a.ts", "lib/b.ts", "README.md"])
      expect((yield* checkedFiles("outdated")).checked).toEqual(["src/a.ts", "lib/b.ts", "README.md"])
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )

  it.effect("checks a share of the files uncertified patterns leave out, and reports those the trait applies to", () =>
    Effect.gen(function* () {
      const everything = yield* checkedFiles("none", { audit: 1 })
      expect(everything.checked).toEqual(["src/a.ts", "lib/b.ts", "README.md"])
      expect(everything.audit).toEqual({ checked: 2, missed: [{ trait: { name: "always-brace" }, file: "lib/b.ts" }] })
      expect(everything.printed).toContain("missed        always-brace by lib/b.ts")
      const little = yield* checkedFiles("none", { audit: 0.000_001 }).pipe(Random.withSeed(1))
      expect(little.checked).toEqual(["src/a.ts"])
      expect(little.audit).toEqual({ checked: 0, missed: [] })
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )

  it.effect("audits nothing that certified patterns leave out, and reports no audit when the run ignores them", () =>
    Effect.gen(function* () {
      const certified = yield* checkedFiles("current", { audit: 1 })
      expect(certified.checked).toEqual(["src/a.ts"])
      expect(certified.audit).toEqual({ checked: 0, missed: [] })
      expect((yield* checkedFiles("none", "ignore")).audit).toBeUndefined()
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )
})

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))((it) => {
  it.effect("traits scopes lists uncertified patterns with their evidence, and --certify certifies them", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
      const traits = path.join(root, "traits")
      const write = (file: string, text: string) => fs.writeFileString(path.join(root, file), text)
      yield* fs.makeDirectory(traits)
      yield* fs.makeDirectory(path.join(root, "src"))
      yield* write("traits/config.json", configText({ exclude: ["traits/**"] }))
      const own: Trait = { ...scoped, scope: { origin: "generated", evidence: ["src/a.ts", "lib/b.ts"] } }
      yield* write("traits/always-brace.md", TraitFile.serialize(own))
      yield* write("src/a.ts", "if (x) { y() }")
      yield* write("src/c.ts", "if (x) { y() }")
      yield* write("notes.md", "Notes.")
      yield* git(root, "init", "--quiet", "--initial-branch", "main")
      const services = Layer.mergeAll(LocalWorkspaceTraitCollection.layer).pipe(Layer.provideMerge(localPaths(traits)))
      const scopesCommand = (args: ReadonlyArray<string>) =>
        Command.runWith(scopes, { version: "1.0.0", renderErrors: false })(args).pipe(Effect.provide(services))

      yield* scopesCommand([])
      const logged = yield* TestConsole.logLines
      const listed = Array.join(Array.map(logged, globalThis.String), "\n")
      expect(listed).toContain("always-brace (generated, not certified)")
      expect(listed).toContain("lets through 2 of 3 project files, such as src/a.ts, src/c.ts")
      expect(listed).toContain("lets through 1 of the 2 files the trait is known to apply to; leaves out lib/b.ts")

      yield* scopesCommand(["--certify", "always-brace", "--by", "Reviewer"])
      const written = yield* fs.readFileString(path.join(traits, "always-brace.md"))
      const certified = yield* TraitFile.parse(written)
      expect(certified.scope?.certified?.by).toBe("Reviewer")
      const standing = yield* standingOf(certified)
      expect(standing).toBe("Certified")
    }).pipe(Effect.provide(TestConsole.layer))
  )
})
