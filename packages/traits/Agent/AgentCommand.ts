import * as Array from "effect/Array"
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Redacted from "effect/Redacted"
import * as Stream from "effect/Stream"

import * as TraitsSession from "../TraitsSession.ts"

/** Receives each line the agent writes to stderr while it runs. Nothing is forwarded when undefined. */
export class AgentLog extends Context.Reference<((line: string) => Effect.Effect<void>) | undefined>(
  "traits/Agent/AgentCommand/AgentLog",
  { defaultValue: () => undefined }
) {}

export const make = ({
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
}) =>
  ChildProcess.make(
    command,
    Array.map(args, (arg) => (arg === "{prompt}" ? Redacted.make(prompt) : arg)),
    {
      cwd: root,
      extendEnv: true,
      env: { [TraitsSession.envKey]: sessionId },
      stdout: "pipe",
      stderr: "pipe",
      stdin: Array.contains(args, "{prompt}") ? "ignore" : Stream.make(new TextEncoder().encode(prompt)),
      // On timeout or cancellation, give the agent time to exit after SIGTERM before sending SIGKILL.
      forceKillAfter: "2 seconds"
    }
  )
