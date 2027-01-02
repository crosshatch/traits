import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"

import { GitIgnore, GitSubmodule } from "../Git/index.ts"
import * as TempRemote from "./TempRemote.ts"
import * as TempRepo from "./TempRepo.ts"

layer(NodeServices.layer)("GitSubmodule", (it) => {
  it.effect("finds the submodule a path is in and runs Git only where one is checked out", () =>
    Effect.gen(function* () {
      const { attach } = yield* TempRemote.make
      const root = yield* TempRepo.make({ "traits/own.trait": "", "empty/.keep": "" })
      yield* attach(root, "vendor")
      yield* Effect.gen(function* () {
        const within = GitSubmodule.containing(["vendor"])
        assert.deepEqual(within("vendor/traits/shared.trait"), Option.some("vendor"))
        assert.deepEqual(within("vendor"), Option.some("vendor"))
        assert.deepEqual(within("vendored/traits/shared.trait"), Option.none())
        const holding = yield* GitSubmodule.holding(["traits/own.trait", "vendor/traits", "vendor/traits/shared.trait"])
        assert.deepEqual(holding, ["vendor"])
        const present = yield* GitSubmodule.checkedOut("vendor")
        assert.isTrue(present)
        const absent = yield* GitSubmodule.checkedOut("empty")
        assert.isFalse(absent)
        const branch = yield* GitSubmodule.checked("vendor", ["symbolic-ref", "--short", "HEAD"])
        assert.strictEqual(branch, "main")
        const refused = yield* Effect.flip(GitSubmodule.checked("empty", ["status"]))
        assert.strictEqual(refused._tag, "SubmoduleNotCheckedOutError")
      }).pipe(Effect.provide(TempRepo.layerRoot(root)))
    })
  )
})

layer(NodeServices.layer)("GitIgnore", (it) => {
  it.effect("gives the paths that .gitignore rules ignore", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ ".gitignore": "node_modules\n", "traits/own.trait": "" })
      const run = Effect.provide(TempRepo.layerRoot(root))
      const ignored = yield* run(GitIgnore.ignored(["traits/own.trait", "node_modules/library/traits/used.trait"]))
      assert.deepEqual(ignored, ["node_modules/library/traits/used.trait"])
      const none = yield* run(GitIgnore.ignored([]))
      assert.deepEqual(none, [])
    })
  )
})
