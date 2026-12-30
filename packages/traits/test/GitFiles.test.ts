import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"

import { GitFiles } from "../Git/index.ts"
import * as TempRepo from "./TempRepo.ts"

layer(NodeServices.layer)("GitFiles", (it) => {
  it.effect("keeps one listing for an operation until the layer is provided locally", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ ".gitignore": "ignored.ts\n", "a.ts": "", "ignored.ts": "" })
      const files = GitFiles.CurrentListing.useSync((listing) => listing.files)
      const seen = yield* Effect.gen(function* () {
        const first = yield* files
        yield* TempRepo.write({ root, file: "b.ts", content: "" })
        const kept = yield* files
        const relisted = yield* Effect.provide(files, GitFiles.layer, { local: true })
        return { first, kept, relisted }
      }).pipe(Effect.provide(TempRepo.layerRoot(root)))
      assert.deepEqual(seen, {
        first: [".gitignore", "a.ts"],
        kept: [".gitignore", "a.ts"],
        relisted: [".gitignore", "a.ts", "b.ts"]
      })
    })
  )
})
