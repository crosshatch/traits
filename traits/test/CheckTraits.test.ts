import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path, Stream, String } from "effect"
import { Digest } from "effect/crypto"
import { FetchHttpClient } from "effect/http"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as CheckReport from "../CheckReport.ts"
import { ProjectPaths } from "../ProjectPaths.ts"
import * as CheckTraits from "../toolkit/CheckTraits.ts"
import * as Trait from "../Trait.ts"
import * as TraitsConfig from "../TraitsConfig.ts"
import { TraitsContext } from "../TraitsContext.ts"
import { TraitStore } from "../TraitStore.ts"

const effectUrl = new URL("../../node_modules/effect/dist/index.js", import.meta.url).href
const aiUrl = new URL("../../node_modules/effect/dist/ai/index.js", import.meta.url).href

const trait = Trait.Trait.make({
  name: Trait.TraitName.make("flag-everything"),
  subject: "Any source.",
  requirement: "Flag every file.",
  purpose: "Make every checked file appear in the report.",
  applicability: "All files."
})

it.effect(
  "applies built-in and configured excludes to relative and absolute include patterns",
  Effect.fn("test.CheckTraits.excludes")(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const sandbox = yield* fs
        .makeTempDirectoryScoped({ prefix: "traits-check-excludes-" })
        .pipe(Effect.flatMap(fs.realPath))
      const root = path.join(sandbox, "project")
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      yield* fs.makeDirectory(root)
      const init = yield* spawner.exitCode(ChildProcess.make("git", ["init", "--quiet"], { cwd: root }))
      expect(init).toBe(0)
      const files = [
        "kept.ts",
        "relative/a.ts",
        "absolute/a.ts",
        "src/a.generated.ts",
        "src/report[1].ts",
        "src/node_modules/pkg/a.ts",
        ".git/a.ts",
        ".worktrees/branch/a.ts",
        "../external/a.ts"
      ]
      for (const file of files) {
        yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true })
        yield* fs.writeFileString(path.join(root, file), "const value = 1\n")
      }
      const add = yield* spawner.exitCode(
        ChildProcess.make("git", ["add", "-f", "relative/a.ts", "kept.ts"], { cwd: root })
      )
      expect(add).toBe(0)
      const external = path.join(sandbox, "external/kept.ts")
      yield* fs.writeFileString(external, "eligible")
      const checkout = path.join(sandbox, "checkout")
      yield* fs.symlink(root, checkout)
      const route = path.join(root, "src/[id]")
      yield* fs.makeDirectory(route)
      yield* fs.makeDirectory(path.join(root, "src/i"))
      yield* fs.writeFileString(path.join(route, "kept.ts"), "route")
      yield* fs.writeFileString(path.join(root, "src/i/unrelated.ts"), "unrelated")
      yield* fs.symlink(path.join(root, "relative/a.ts"), path.join(root, "alias.ts"))
      yield* fs.writeFileString(
        path.join(root, "traits.ts"),
        String.stripMargin(`
        |import { Effect, Layer, Record } from ${JSON.stringify(effectUrl)};
        |import { DecisionModel } from ${JSON.stringify(aiUrl)};
        |export default {
        |  excludeGitignored: false,
        |  excludes: ["relative/**", "src/report[[]1[]].ts", "**/*.generated.ts", "../external/**", ${JSON.stringify(path.join(root, "absolute", "**"))}],
        |  layerDecisionModel: Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
        |    decide: (options) => !${JSON.stringify([path.join(root, "kept.ts"), path.join(route, "kept.ts"), external])}.includes(options.state.source.location.path)
        |      ? Effect.die(new Error("Excluded file reached the decision model"))
        |      : Effect.succeed({
        |      answers: Record.map(options.decisions, () => ({
        |        _tag: "Classify", label: "violation",
        |        probabilities: { compliant: 0, violation: 1, "not-applicable": 0, inconclusive: 0 }
        |      })),
        |      usage: { inputTokens: undefined, outputTokens: undefined }
        |    })
        |  })),
        |  layerLanguageModel: Layer.empty
        |};
        `)
      )
      const cwd = path.resolve()
      yield* Effect.acquireRelease(
        Effect.sync(() => process.chdir(root)),
        () => Effect.sync(() => process.chdir(cwd))
      )
      const check = Effect.fnUntraced(
        function* (include: ReadonlyArray<string>, excludes?: ReadonlyArray<string>, excludeGitignored = false) {
          const reads: Array<string> = []
          const toolkit = yield* CheckTraits.toolkit
          const stream = yield* toolkit.handle("check_traits", { include }).pipe(
            Effect.updateService(TraitsContext, (context) => ({
              ...context,
              config: { ...context.config, excludeGitignored },
              excludes: excludes ?? context.excludes
            })),
            Effect.updateService(FileSystem.FileSystem, (service) => ({
              ...service,
              readFileString: (file, encoding) => {
                reads.push(file)
                return service.readFileString(file, encoding)
              }
            }))
          )
          const [result] = yield* Stream.runCollect(stream)
          if (result?.isFailure === true) {
            expect(reads).toEqual([])
            return result.result
          }
          const paths = Array.map((result!.result as CheckReport.CheckReport).files, (file) => file.path)
          expect(reads).toEqual(paths)
          return paths
        },
        Effect.provide(
          CheckTraits.layer.pipe(
            Layer.provideMerge(TraitsConfig.layer),
            Layer.provideMerge(Layer.succeed(ProjectPaths, { projectRoot: root, traitsDirectory: root })),
            Layer.provideMerge(
              Layer.succeed(TraitStore, { ls: Effect.succeed([trait]) } as unknown as TraitStore["Service"])
            )
          )
        )
      )
      const relative = yield* check(files)
      const absolute = yield* check(Array.map(files, (file) => path.join(root, file)))
      const blocked = yield* check([
        "src/report*.ts",
        "src/**/*.generated.ts",
        "../proj*/relative/**",
        "RELATIVE/a.ts",
        "alias.ts"
      ])
      expect(blocked).toEqual([])
      expect(relative).toEqual([path.join(root, "kept.ts")])
      expect(absolute).toEqual([path.join(root, "kept.ts")])
      for (const git of [false, true]) {
        const selected = yield* check(["relative/a.ts", "kept.ts"], [path.join(checkout, "relative", "**")], git)
        expect(selected).toEqual([path.join(root, "kept.ts")])
      }
      if (yield* fs.exists(path.join(root, "RELATIVE"))) {
        const caseAlias = yield* check(["relative/a.ts"], ["RELATIVE/**"])
        expect(caseAlias).toEqual([])
      }
      const outside = yield* check([external, "kept.ts"], ["**/kept.ts"])
      expect(outside).toEqual([external])
      for (const pattern of [".", root, path.parse(root).root]) {
        const skipped = yield* check(["**/*.ts", "kept.ts"], [pattern])
        expect(skipped).toEqual([])
      }
      const invalid = yield* check(["kept.ts", "**/../**/*.ts"])
      expect(invalid).toMatchObject({
        _tag: "ToolExecutionError",
        details: expect.stringContaining("PathFilter patterns")
      })
      if (process.platform === "darwin") {
        const alias = yield* check([`/System/Volumes/Data${root}/relative/a.ts`])
        expect(alias).toEqual([])
      }
      yield* fs.symlink(path.join(root, "missing.ts"), path.join(root, "dangling.ts"))
      yield* fs.symlink(path.join(root, "loop.ts"), path.join(root, "loop.ts"))
      // Paths that resolve to nothing can't hide a source, so they must not fail the rest of the check.
      const unresolvable = {
        excludeBeneathFile: yield* check(["relative/a.ts", "kept.ts"], ["relative/a.ts/sub/**", "relative/**"]),
        excludeLoop: yield* check(["relative/a.ts", "kept.ts"], ["loop.ts/**", "relative/**"]),
        includeDangling: yield* check(["dangling.ts", "kept.ts"], [])
      }
      const kept = [path.join(root, "kept.ts")]
      expect(unresolvable).toEqual({
        excludeBeneathFile: kept,
        excludeLoop: kept,
        includeDangling: kept
      })
      process.chdir(route)
      const nested = yield* check(["**/*.ts"])
      expect(nested).toEqual([path.join(route, "kept.ts")])
    },
    Effect.provide([NodeServices.layer, Digest.layerWebCrypto, FetchHttpClient.layer])
  )
)
