import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Option from "effect/Option"
import * as Path from "effect/Path"

import { which } from "../util/which.ts"
import * as TempRepo from "./TempRepo.ts"

layer(NodeServices.layer)("which", (it) => {
  it.effect("finds a command that is an executable file, however it is spelled", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      if (path.sep === "\\") {
        return
      }
      const root = yield* fs.makeTempDirectoryScoped()
      const command = "./agent $HOME 'quoted'"
      const file = path.join(root, command)
      yield* TempRepo.write({ root, file: command, content: "#!/bin/sh\nexit 1\n" })
      yield* fs.chmod(file, 0o644)
      const disabled = yield* which(command, root)
      assert.deepEqual(disabled, Option.none())
      yield* fs.chmod(file, 0o755)
      const enabled = yield* which(command, root)
      assert.deepEqual(enabled, Option.some(file))
    })
  )

  it.effect("searches PATH for a bare name", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      if (path.sep === "\\") {
        return
      }
      const found = yield* which("sh", ".")
      assert.isTrue(Option.isSome(found))
      const missing = yield* which("no-such-command-anywhere", ".")
      assert.deepEqual(missing, Option.none())
    })
  )
})
