import { assert, describe, it } from "@effect/vitest"
import { Effect, String } from "effect"

import * as Replay from "../Retrieval/Replay.ts"

const limits = { maxRequests: 2, maxMatches: 4, maxTokens: 800 }
const source = 'import { toCode as normalize } from "./index.ts"\nexport const result = normalize("abc")'
const scope = { path: "src/caller.ts" }
const parameters = { start: 0, end: source.length }
const type = { strategy: "type", scope, parameters }
const declaration = { strategy: "declaration", scope, parameters }
const files = (body: string) =>
  new Map([
    ["tsconfig.json", '{"compilerOptions":{"noEmit":true,"strict":true,"allowImportingTsExtensions":true}}'],
    [scope.path, source],
    ["src/index.ts", 'export { parseCode as toCode } from "./origin.ts"'],
    [
      "src/origin.ts",
      'import { validate } from "./validation.ts"\nexport const parseCode = (s: string) => validate(s)'
    ],
    ["src/validation.ts", `export const validate = (s: string) => ${body}`]
  ])

describe("retrieval with the TypeScript compiler", () => {
  it.effect("follows aliases and changes only the type observation for an indirect return change", () =>
    Effect.gen(function* () {
      const replay = yield* Replay.make(files("s.trim()"), limits)
      const first = yield* replay([type, declaration])
      const result = first[0]?.outcome
      const definition = first[1]?.outcome
      assert.strictEqual(result?._tag, "Complete")
      assert.strictEqual(definition?._tag, "Complete")
      if (result?._tag !== "Complete" || definition?._tag !== "Complete") return
      assert.include(result.evidence, '"returnType":"string"')
      assert.include(definition.evidence, "src/origin.ts")
      assert.include(definition.evidence, "validate(s)")
      assert.notInclude(definition.evidence, "/workspace/")
      const updated = yield* Replay.make(files("Number(s)"), limits)
      const second = yield* updated([type, declaration])
      assert.deepEqual(second[1], first[1])
      const changed = second[0]?.outcome
      if (changed?._tag !== "Complete") return assert.fail("Expected a resolved return type")
      assert.include(changed.evidence, '"returnType":"number"')
    })
  )

  it.effect("resolves overloads by call site and accepts exact UTF-16 offsets", () =>
    Effect.gen(function* () {
      const text =
        "function id(x: string): string; function id(x: number): number; function id(x: string | number) {return x}\n/* 🐱 */ id(123)"
      const replay = yield* Replay.make(new Map([[scope.path, text]]), limits)
      const [result] = yield* replay([{ ...type, parameters: { offset: text.length - "id(123)".length } }])
      if (result?.outcome._tag !== "Complete") return assert.fail("Expected an instantiated signature")
      assert.include(result.outcome.evidence, '"returnType":"number"')
    })
  )

  it.effect("rejects unsupported paths, missing definitions, broad types and over-budget calls", () =>
    Effect.gen(function* () {
      const unsupported = yield* Replay.make(new Map([["notes.md", "normalize()"]]), limits)
      const [other] = yield* unsupported([{ ...type, scope: { path: "notes.md" } }])
      assert.strictEqual(other?.outcome._tag, "Unsupported")
      const broken = files("s")
      broken.delete("src/origin.ts")
      const missing = yield* Replay.make(broken, limits)
      const [result] = yield* missing([type])
      assert.strictEqual(result?.outcome._tag, "Unresolved")
      const broad = yield* Replay.make(files("s as unknown"), limits)
      const [unknown] = yield* broad([type])
      assert.strictEqual(unknown?.outcome._tag, "Unresolved")
      const text = String.repeat("normalize('abc');", 5)
      const crowded = yield* Replay.make(new Map([[scope.path, text]]), limits)
      const [many] = yield* crowded([{ ...type, parameters: { start: 0, end: text.length } }])
      assert.strictEqual(many?.outcome._tag, "Truncated")
    })
  )
})
