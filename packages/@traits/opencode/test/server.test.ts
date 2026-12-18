import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Plugin } from "@opencode/plugin/effect"
import { AbsolutePath, Location, OpenCode } from "@opencode/sdk/effect"
import { Array, DateTime, Effect, FileSystem, Option, Path, pipe, Schedule, Schema as S, String } from "effect"

import { type Check, make, TraitViolation } from "../server.ts"

/** A value as JSON text, for asserting on what a result contains. */
const toJson = (value: unknown) => pipe(value, S.encodeUnknownEffect(S.fromJsonString(S.Unknown)), Effect.orDie)

/**
 * Runs `code` as a Code Mode automation in an embedded OpenCode host with the traits plugin installed around `check`,
 * alongside a `probe` tool that counts its runs. Automations need no model and go through the same tool hooks as a
 * model's calls. `results` holds each completed call's result as it left every hook, by tool.
 */
const run = Effect.fnUntraced(function* (check: Check, code: string) {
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
    plugins: [probe, make(check), recorder],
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
    trigger: { type: "at", at: now.pipe(DateTime.add({ milliseconds: 200 }), DateTime.formatIso) },
    action: { type: "code", code }
  })
  const info = yield* opencode.experimental.automation.get({ automationID: automation.id }).pipe(
    Effect.repeat({
      schedule: Schedule.spaced("100 millis"),
      until: (info) => info.lastOutcome !== undefined
    }),
    Effect.timeout("20 seconds")
  )
  return { info, runs, results }
})

const callProbe = "return { state: await tools.probe({}) }"

const usesVar = String.includes("var ")

layer(NodeServices.layer, { excludeTestServices: true })("plugin in an embedded OpenCode host", (it) => {
  it.effect(
    "stops a call its guard rejects before the tool runs",
    Effect.fn(function* () {
      const { info, runs } = yield* run(
        (params) => (params._tag === "Tool" ? TraitViolation.make({ reason: "probe is blocked" }) : Effect.void),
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
    "returns violations in a written file with the result, and none once an edit fixes them",
    Effect.fn(function* () {
      const checked: string[] = []
      const script = String.stripMargin(`
      |const bad = await tools.write({ path: "src/a.ts", content: "var a = 1\\n" })
      |const good = await tools.edit({ path: "src/a.ts", oldString: "var", newString: "const" })
      |return { state: { bad, good } }
      `)
      const { info } = yield* run((params) => {
        if (params._tag !== "Artifact") return Effect.void
        const { content } = params.artifact
        checked.push(content)
        return usesVar(content) ? TraitViolation.make({ reason: "use const, not var" }) : Effect.void
      }, script)
      const state = info.state as { readonly bad: unknown; readonly good: unknown } | undefined
      const bad = yield* toJson(state?.bad ?? null)
      const good = yield* toJson(state?.good ?? null)
      assert.deepStrictEqual(checked, ["var a = 1\n", "const a = 1\n"], info.lastOutput)
      assert.include(bad, "src/a.ts:")
      assert.include(bad, "use const, not var")
      assert.notInclude(good, "Trait violations")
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
        if (params._tag !== "Artifact") return Effect.void
        if (pipe(params.artifact.path, String.endsWith("c.ts"))) return Effect.die("boom")
        return usesVar(params.artifact.content) ? TraitViolation.make({ reason: "use const, not var" }) : Effect.void
      }, script)
      const patch = pipe(
        results,
        Array.findFirst(([tool]) => tool === "patch"),
        Option.map(([, content]) => content),
        Option.getOrUndefined
      )
      const recorded = yield* toJson(results)
      assert.isDefined(patch, recorded)
      assert.include(patch, "- b.ts: use const, not var")
      assert.include(patch, "- c.ts: The trait check failed to run on this file")
    }),
    30_000
  )
})
