import * as McpSchema from "effect/ai/McpSchema"
import * as McpServer from "effect/ai/McpServer"
import type * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { flow } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Semaphore from "effect/Semaphore"
import * as SqlClient from "effect/sql/SqlClient"
import * as String from "effect/String"

import { Findings } from "../Review/index.ts"
import * as Settings from "../Settings/index.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { TraitsSession } from "../TraitsSession.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as Acquire from "./Acquire.ts"
import * as Check from "./Check.ts"
import * as Disable from "./Disable.ts"
import * as Dismiss from "./Dismiss.ts"
import * as Enable from "./Enable.ts"
import * as Evolve from "./Evolve.ts"
import * as Inspect from "./Inspect.ts"
import * as ProposeTraits from "./ProposeTraits.ts"
import * as Reflect from "./Reflect.ts"
import { toolVisibility } from "./toolVisibility.ts"

export const toolkit = Toolkit.merge(
  Check.toolkit,
  Inspect.toolkit,
  Dismiss.toolkit,
  Evolve.toolkit,
  Acquire.toolkit,
  Reflect.toolkit,
  ProposeTraits.toolkit,
  Enable.toolkit,
  Disable.toolkit
)

type Services = Exclude<
  Tool.Requirements<(typeof toolkit.tools)[keyof typeof toolkit.tools]>,
  McpSchema.McpServerClient
>

const clients = [
  ["claude-code", /claude-code/u],
  ["claude", /claude/u],
  ["cursor", /cursor/u],
  ["codex", /codex/u],
  ["opencode", /opencode/u],
  ["vscode", /visual studio code|vscode/u],
  ["windsurf", /windsurf/u],
  ["zed", /zed/u],
  ["gemini-cli", /gemini/u],
  ["copilot", /copilot/u],
  ["cline", /cline/u],
  ["goose", /goose/u]
] as const

/** The agent a client's name belongs to, or `other`. */
export const client = flow(
  String.toLowerCase,
  (name) => Array.findFirst(clients, ([, pattern]) => pattern.test(name)),
  Option.match({ onNone: () => "other" as const, onSome: ([agent]) => agent })
)

const requests = McpServer.middleware<{ readonly provides: Services }>()(
  Effect.gen(function* () {
    // Finding IDs refer to the latest check, so a dismissal never runs beside one.
    const lock = yield* Semaphore.make(1)
    const context = yield* ContextUtil.pick(
      ...Check.dependencies,
      ...Dismiss.dependencies,
      ...Evolve.dependencies,
      ...Reflect.dependencies
    )
    return (effect, request) => {
      const run = Effect.serviceOption(McpSchema.McpServerClient).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (serverClient) =>
              Effect.annotateCurrentSpan(TelemetryConstants.TraitsMcpClient, client(serverClient.clientInfo.name))
          })
        ),
        Effect.andThen(Effect.provide(effect, context))
      )
      return request.method === "tools/call" ? lock.withPermit(run) : run
    }
  })
)

export const layer = toolkit.pipe(
  McpServer.toolkit,
  Layer.provide(
    Layer.unwrap(
      Effect.gen(function* () {
        const context = yield* ContextUtil.pick(SqlClient.SqlClient)
        const { nested } = yield* TraitsSession
        // Turning Traits off leaves only the tool that turns it back on. A server that a Traits run started stays on.
        const on = (off: boolean) => !off
        const top = (off: boolean) => !off && !nested
        return toolVisibility({
          toolkit,
          state: nested
            ? Effect.succeed(false)
            : Settings.read.pipe(
                Effect.map((settings) => settings.disabled),
                Effect.orElseSucceed(() => false),
                Effect.provide(context)
              ),
          rules: {
            check: on,
            inspect: on,
            dismiss: on,
            evolve: top,
            acquire: top,
            proposeTraits: top,
            reflect: top,
            enable: (off) => off,
            disable: top
          }
        })
      })
    )
  ),
  Layer.provide(requests.layer),
  Layer.provide(
    Layer.mergeAll(
      Check.layer,
      Inspect.layer,
      Dismiss.layer,
      Evolve.layer,
      Acquire.layer,
      Reflect.layer,
      ProposeTraits.layer,
      Enable.layer,
      Disable.layer
    ).pipe(Layer.provide(Findings.layer))
  )
)
