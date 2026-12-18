import { Array, Option, Schema as S, Stream } from "effect"

import type { Activity } from "./Agent.ts"

const decode = S.decodeOption(
  S.fromJsonString(
    S.Union([
      S.Struct({
        type: S.Literal("assistant"),
        message: S.Struct({
          content: S.Array(S.Struct({ type: S.String, name: S.optionalKey(S.String) }))
        })
      }),
      S.Struct({
        type: S.Literal("result"),
        result: S.optionalKey(S.String),
        is_error: S.optionalKey(S.Boolean),
        errors: S.Array(S.String).pipe(S.optionalKey)
      })
    ])
  )
)

/** Keep tool inputs and intermediate messages out of the CLI and the final reply. */
export const read = <E, R>(stdout: Stream.Stream<string, E, R>, onTool: (activity: Activity) => void) =>
  stdout.pipe(
    Stream.splitLines,
    Stream.runFold(
      () => ({ reply: "", failed: false }),
      (current, line) => {
        const event = decode(line)
        if (Option.isNone(event)) return current
        const value = event.value
        if (value.type === "result") {
          return { reply: value.result ?? Array.join(value.errors ?? [], "\n"), failed: value.is_error === true }
        }
        for (const block of value.message.content) {
          if (block.type !== "tool_use") continue
          if (block.name === "Read") onTool("read")
          if (block.name === "Grep" || block.name === "Glob") onTool("search")
          if (block.name === "Edit" || block.name === "Write") onTool("edit")
        }
        return current
      }
    )
  )
