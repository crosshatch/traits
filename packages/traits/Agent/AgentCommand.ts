import { Array, Context, Effect, Redacted, Stream } from "effect"
import { ChildProcess } from "effect/process"

import * as TraitsSession from "../TraitsSession.ts"

export class AgentStderr extends Context.Reference<"pipe" | "inherit">("traits/Agent/AgentCommand/AgentStderr", {
  defaultValue: () => "pipe"
}) {}

export const make = Effect.fnUntraced(function* ({
  command,
  args,
  root,
  sessionId,
  prompt
}: {
  readonly command: string
  readonly args: ReadonlyArray<string>
  readonly root: string
  readonly sessionId: string
  readonly prompt: string
}) {
  const stderr = yield* AgentStderr
  return ChildProcess.make(
    command,
    Array.map(args, (arg) => (arg === "{prompt}" ? Redacted.make(prompt) : arg)),
    {
      cwd: root,
      extendEnv: true,
      env: { [TraitsSession.envKey]: sessionId },
      stdout: "pipe",
      stderr,
      stdin: Array.contains(args, "{prompt}") ? "ignore" : Stream.make(new TextEncoder().encode(prompt)),
      // On timeout or cancellation, give the agent time to exit after SIGTERM before sending SIGKILL.
      forceKillAfter: "2 seconds"
    }
  )
})
