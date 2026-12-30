import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import { Plugin } from "@opencode/plugin/effect"
import { AbsolutePath, Location, OpenCode } from "@opencode/sdk/effect"
import * as Array from "effect/Array"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { flow, pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Server from "../server.ts"

/** A value as JSON text, for asserting on what a result contains. */
const toJson = flow(S.encodeUnknownEffect(S.fromJsonString(S.Unknown)), Effect.orDie)

/** Runs `code` as an automation in an OpenCode host with the traits plugin around `check` and a `probe` tool. */
const run = Effect.fnUntraced(function* (check: Server.Check, code: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "traits-opencode-" })

  let runs = 0
  const probe = Plugin.define({
    id: "probe",
    effect: (ctx) =>
      ctx.tool.transform((editor) => {
        editor.add({
          name: "probe",
          description: "Records that it ran",
          input: S.Struct({}),
          options: { codemode: true },
          execute: () =>
            Effect.sync(() => {
              runs++
              return { content: "probed" }
            })
        })
        for (const id of ["write", "edit", "patch"]) {
          editor.update(id, (tool) => {
            tool.options = { ...tool.options, codemode: true }
          })
        }
      })
  })

  const results: (readonly [string, string])[] = []
  const recorder = Plugin.define({
    id: "recorder",
    effect: (ctx) =>
      ctx.tool.hook("execute.after", (event) =>
        event.status === "completed"
          ? toJson(event.result.content ?? null).pipe(
              Effect.map((content) => {
                results.push([event.tool, content])
              })
            )
          : Effect.void
      )
  })

  const opencode = yield* OpenCode.create({
    plugins: [probe, Server.make(check), recorder],
    database: { path: path.join(root, "opencode.db") },
    config: { directory: path.join(root, "config"), project: false, claude: false },
    instructions: { claude: false },
    models: { fetch: false },
    fs: { filewatcher: false }
  })
  const session = yield* opencode.sessions.create({
    location: Location.Ref.make({ directory: AbsolutePath.make(root) })
  })
  const now = yield* DateTime.now
  const automation = yield* opencode.experimental.automation.create({
    name: "probe",
    sessionID: session.id,
    trigger: { type: "at", at: now.pipe(DateTime.add({ days: 1 }), DateTime.formatIso) },
    action: { type: "code", code }
  })
  // Run explicitly so a slow host cannot miss a near-future trigger during setup.
  return yield* opencode.experimental.automation.run({ automationID: automation.id }).pipe(
    Effect.timeout("20 seconds"),
    Effect.map((info) => ({ info, runs, results }))
  )
})

const callProbe = "return { state: await tools.probe({}) }"

const usesVar = String.includes("var ")

layer(NodeServices.layer, { excludeTestServices: true })("plugin in an embedded OpenCode host", (it) => {
  it.effect(
    "stops a call its guard rejects before the tool runs",
    Effect.fn(function* () {
      const { info, runs } = yield* run(
        (params) =>
          params._tag === "Tool"
            ? Server.TraitSuspicionError.make({
                trait: "no-probe",
                correction: "probe is blocked",
                reason: Server.TraitSuspicionErrorReason.cases.ToolCall.make({})
              })
            : Effect.void,
        callProbe
      )
      assert.strictEqual(runs, 0)
      assert.include(info.lastOutput, "probe is blocked")
    }),
    30_000
  )

  it.effect(
    "runs a call its guard allows, with the guard's context in the result",
    Effect.fn(function* () {
      const { info, runs } = yield* run(
        (params) => Effect.succeed(params._tag === "Tool" ? { context: ["mind X"] } : {}),
        callProbe
      )
      const state = yield* toJson(info.state ?? null)
      assert.strictEqual(runs, 1)
      assert.include(state, "mind X")
    }),
    30_000
  )

  it.effect(
    "returns suspicions in a written file with the result, and none once an edit fixes them",
    Effect.fn(function* () {
      const checked: string[] = []
      const script = String.stripMargin(`
      |const bad = await tools.write({ path: "src/a.ts", content: "var a = 1\\n" })
      |const good = await tools.edit({ path: "src/a.ts", oldString: "var", newString: "const" })
      |return { state: { bad, good } }
      `)
      const { info } = yield* run((params) => {
        if (params._tag !== "Artifact") {
          return Effect.void
        }
        const { content } = params.artifact
        checked.push(content)
        return usesVar(content)
          ? Server.TraitSuspicionError.make({
              trait: "prefer-const",
              correction: "use const, not var",
              reason: Server.TraitSuspicionErrorReason.cases.WrittenFile.make({})
            })
          : Effect.void
      }, script)
      const state = info.state as { readonly bad: unknown; readonly good: unknown } | undefined
      const bad = yield* toJson(state?.bad ?? null)
      const good = yield* toJson(state?.good ?? null)
      assert.deepStrictEqual(checked, ["var a = 1\n", "const a = 1\n"], info.lastOutput)
      assert.match(bad, /src(?:\/|\\\\)a\.ts:/u)
      assert.include(bad, "use const, not var")
      assert.notInclude(good, "Trait suspicions")
    }),
    30_000
  )

  it.effect(
    "checks the files a tool reports writing, a crash counting against the file it crashed on",
    Effect.fn(function* () {
      const script = String.stripMargin(`
      |await tools.patch({
      |  patchText: "*** Begin Patch\\n*** Add File: b.ts\\n+var b = 1\\n*** Add File: c.ts\\n+const c = 1\\n*** End Patch"
      |})
      `)
      const { results } = yield* run((params) => {
        if (params._tag !== "Artifact") {
          return Effect.void
        }
        if (pipe(params.artifact.path, String.endsWith("c.ts"))) {
          return Effect.die("boom")
        }
        return usesVar(params.artifact.content)
          ? Server.TraitSuspicionError.make({
              trait: "prefer-const",
              correction: "use const, not var",
              reason: Server.TraitSuspicionErrorReason.cases.WrittenFile.make({})
            })
          : Effect.void
      }, script)
      const patch = pipe(
        results,
        Array.findFirst(([tool]) => tool === "patch"),
        Option.map(([, content]) => content),
        Option.getOrUndefined
      )
      const recorded = yield* toJson(results)
      assert.isDefined(patch, recorded)
      assert.include(patch, "- b.ts: prefer-const: use const, not var")
      assert.include(patch, "- c.ts: The trait check failed to run on this file")
    }),
    30_000
  )
})
