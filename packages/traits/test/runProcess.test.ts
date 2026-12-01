import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Effect } from "effect"

import { runProcess } from "../util/process/runProcess.ts"

layer(NodeServices.layer)((it) => {
  it.effect("gives a command no input, so one that reads its input to the end finishes", () =>
    Effect.gen(function* () {
      const { stdout } = yield* runProcess({
        command: process.execPath,
        args: ["-e", "process.stdin.resume(); process.stdin.on('end', () => console.log('read it all'))"],
        cwd: process.cwd()
      }).pipe(Effect.timeout("5 seconds"))
      expect(stdout).toBe("read it all\n")
    })
  )
})
