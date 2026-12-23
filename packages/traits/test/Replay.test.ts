import { assert, describe, it } from "@effect/vitest"
import { Array, Effect } from "effect"

import { RetrievalRequest } from "../Retrieval/index.ts"
import * as Replay from "../Retrieval/Replay.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"

const limits = Replay.ReplayLimits.make({ maxRequests: 2, maxMatches: 5, maxTokens: 1000 })
const search = RetrievalRequest.make({
  strategy: "search",
  scope: { include: ["src/**/*.ts"] },
  parameters: { literal: "a.b" }
})
const scope = { path: "src/index.ts" }
const excerpt = RetrievalRequest.make({ strategy: "excerpt", scope, parameters: { start: 2, end: 3 } })
const imports = RetrievalRequest.make({ strategy: "imports", scope, parameters: {} })
const exportsRequest = RetrievalRequest.make({ ...imports, strategy: "exports" })

describe("retrieval replay", () => {
  it.effect("shares equivalent searches in a snapshot and refreshes membership on the next one", () =>
    Effect.gen(function* () {
      const files = new Map([
        ["src/z.ts", "axb\r\na.b"],
        ["outside.ts", "a.b"],
        ["src/a.ts", "a.b()"]
      ])
      const replay = yield* Replay.make(files, limits)
      const first = yield* replay([search])
      assert.deepEqual(first[0]?.outcome, {
        _tag: "Complete",
        question: "literal-occurrences",
        evidence: '[{"line":1,"path":"src/a.ts","text":"a.b()"},{"line":2,"path":"src/z.ts","text":"a.b"}]'
      })
      files.delete("src/a.ts")
      files.set("src/z.ts", "axb")
      const again = yield* replay([{ ...search, parameters: { literal: "a.b" } }])
      assert.strictEqual(first[0]?.outcome, again[0]?.outcome)
      const fresh = yield* Replay.make(files, limits)
      const empty = yield* fresh([search])
      assert.deepEqual(empty[0]?.outcome, { _tag: "Complete", question: "literal-occurrences", evidence: "[]" })
      files.set("src/new.ts", "a.b")
      const added = yield* Replay.make(files, limits)
      const changed = yield* added([search])
      assert.notDeepEqual(changed, empty)
    })
  )

  it.effect("reads inclusive lines and all direct declarations, including aliases after other code", () =>
    Effect.gen(function* () {
      const source = '// 🐱\nconst x = 1\nimport { a as b } from "./a"\nexport * as C from "./c"\nexport { b as d }'
      const replay = yield* Replay.make(new Map([[scope.path, source]]), limits)
      const lines = yield* replay([excerpt])
      assert.deepEqual(lines[0]?.outcome, {
        _tag: "Complete",
        question: "line-excerpt",
        evidence: '["const x = 1","import { a as b } from \\"./a\\""]'
      })
      const result = yield* replay([imports, exportsRequest])
      assert.deepEqual(
        Array.map(result, (item) => item.outcome),
        [
          {
            _tag: "Complete",
            question: "import-declarations",
            evidence: '["import { a as b } from \\"./a\\""]'
          },
          {
            _tag: "Complete",
            question: "export-declarations",
            evidence: '["export * as C from \\"./c\\"","export { b as d }"]'
          }
        ]
      )
    })
  )

  it.effect("keeps missing, unreadable, invalid and unsupported inputs incomplete", () =>
    Effect.gen(function* () {
      const replay = yield* Replay.make(
        new Map([
          [scope.path, "export {"],
          ["src/broken.ts", undefined],
          ["doc.md", "text"]
        ]),
        limits
      )
      for (const request of [search, imports, excerpt, { ...imports, scope: { path: "missing.ts" } }]) {
        const result = yield* replay([request])
        assert.strictEqual(result[0]?.outcome._tag, "Unresolved")
      }
      for (const request of [
        { ...imports, strategy: "unknown" },
        { ...imports, scope: { path: "doc.md" } },
        { ...imports, scope: { path: "../secret.ts" } },
        { ...search, parameters: { literal: "a", extra: true } },
        { ...excerpt, parameters: { start: 3, end: 2 } }
      ]) {
        const result = yield* replay([request])
        assert.strictEqual(result[0]?.outcome._tag, "Unsupported")
      }
    })
  )

  it.effect("preserves the first result when the framed evidence or request count exceeds the limit", () =>
    Effect.gen(function* () {
      const files = new Map([[scope.path, "a.b\na.b\nthird"]])
      const counter = yield* TokenCounter
      const replay = yield* Replay.make(files, limits)
      const first = yield* replay([excerpt])
      const block = yield* Replay.renderEvidence(first)
      const one = yield* Replay.make(files, { ...limits, maxTokens: counter.count(block) })
      const pair = yield* one([imports, excerpt])
      assert.strictEqual(pair[0]?.outcome._tag, "Complete")
      assert.strictEqual(pair[1]?.outcome._tag, "Truncated")
      const solo = yield* one([excerpt])
      assert.deepEqual(solo, first)
      for (const override of [{ maxRequests: 1 }, { maxTokens: counter.count(block) }, { maxMatches: 1 }]) {
        const bounded = yield* Replay.make(files, { ...limits, ...override })
        const result = yield* bounded([excerpt, search])
        assert.deepEqual(result[0], first[0])
        assert.strictEqual(result[1]?.outcome._tag, "Truncated")
      }
    })
  )
})
