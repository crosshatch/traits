import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"

import * as Github from "../Github/index.ts"
import * as TempRemote from "./TempRemote.ts"
import * as TempRepo from "./TempRepo.ts"

const { git, repository } = TempRemote

layer(NodeServices.layer)("Github", (it) => {
  it.effect("says who the user is to a repository", () =>
    Effect.gen(function* () {
      const { remote, state, layer: github } = yield* TempRemote.make
      const administered = yield* Github.repository(remote).pipe(Effect.provide(github))
      assert.deepEqual(administered, { name: repository, administrator: true, defaultBranch: "main" })
      state.administrator = false
      const other = yield* Github.repository(remote).pipe(Effect.provide(github))
      assert.isFalse(other.administrator)
    })
  )

  it.effect("opens a pull request from a pushed branch, merges it and finds it merged", () =>
    Effect.gen(function* () {
      const { remote, state, attach, layer: github } = yield* TempRemote.make
      const root = yield* TempRepo.make({})
      const clone = yield* attach(root, "vendor")
      yield* git(clone, ["checkout", "--quiet", "-b", "change"])
      yield* TempRepo.write({ root: clone, file: "traits/ours.trait", content: TempRemote.definition("ours") })
      yield* git(clone, ["add", "."])
      yield* git(clone, ["commit", "--quiet", "-m", "ours"])
      yield* git(clone, ["push", "--quiet", "origin", "change"])
      const branch = { repository, head: "change" }
      yield* Effect.gen(function* () {
        const none = yield* Github.pullRequest(branch)
        assert.isUndefined(none)
        const opened = yield* Github.open({ ...branch, base: "main", title: "Ours", body: "Why." })
        assert.strictEqual(opened.state, "OPEN")
        const found = yield* Github.pullRequest(branch)
        assert.deepEqual(found, opened)
        state.mergeable = false
        const refused = yield* Effect.flip(Github.merge(opened.url))
        assert.strictEqual(refused._tag, "ProcessError")
        const waiting = yield* Github.pullRequest(branch)
        assert.deepEqual(waiting, opened)
        state.mergeable = true
        yield* Github.merge(opened.url)
        const merged = yield* Github.pullRequest(branch)
        assert.deepEqual(merged, { url: opened.url, state: "MERGED" })
      }).pipe(Effect.provide(github))
      const files = yield* git(remote, ["ls-tree", "--name-only", "main", "traits/"])
      assert.strictEqual(files, "traits/ours.trait\ntraits/shared.trait")
    })
  )
})
