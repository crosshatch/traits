// traits-ignore-file effect-utilities-with-native-behavior-exceptions: This module runs in OpenCode's plugin host, which does not provide the project's Effect installation.
// traits-ignore-file effect-platform-services: This module runs in OpenCode's plugin host, which does not provide the project's Effect installation.
// traits-ignore-file effect-based-exception-handling: This module runs in OpenCode's plugin host, which does not provide the project's Effect installation.
/* oxlint-disable effecttsgo/prefer-effect-array, effecttsgo/prefer-effect-string, effecttsgo/async-function, effecttsgo/new-promise, effecttsgo/global-console -- Effect is unavailable in OpenCode's plugin host. */
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

/** The parts of OpenCode's plugin context this plugin uses, declared here to avoid depending on @opencode/plugin. */
export interface Context {
  readonly event: {
    readonly subscribe: (options: {
      readonly types: ["session.execution.succeeded"]
      readonly signal: AbortSignal
    }) => AsyncIterable<{ readonly data: { readonly sessionID: string } }>
  }
  readonly session: {
    readonly get: (input: { readonly sessionID: string }) => Promise<{
      readonly parentID?: string | undefined
      readonly location: { readonly directory: string }
    }>
    readonly context: (input: { readonly sessionID: string }) => Promise<ReadonlyArray<Message>>
    readonly synthetic: (input: {
      readonly sessionID: string
      readonly text: string
      readonly description?: string
      readonly resume?: boolean
    }) => Promise<unknown>
  }
}

export interface Message {
  readonly id: string
  readonly type: string
  readonly text?: string | undefined
  readonly content?: ReadonlyArray<unknown> | undefined
}

export interface Draft {
  readonly candidates: ReadonlyArray<unknown>
  readonly message?: string | undefined
}

/** Drafts capture candidates for the user messages of one turn, in the project at `directory`. */
export type Capture = (directory: string, userMessages: ReadonlyArray<string>) => Promise<Draft>

const capture: Capture = (directory, userMessages) =>
  new Promise((resolve, reject) => {
    // The built module sits beside bin.js; the source module sits beside bin.ts.
    const bin = fileURLToPath(
      new URL(new URL(import.meta.url).pathname.endsWith(".ts") ? "./bin.ts" : "./bin.js", import.meta.url)
    )
    const child = spawn("node", [bin, "capture"], { cwd: directory, stdio: ["pipe", "pipe", "pipe"] })
    const output = { stdout: "", stderr: "" }
    child.stdout.on("data", (chunk) => {
      output.stdout += chunk
    })
    child.stderr.on("data", (chunk) => {
      output.stderr += chunk
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`traits capture exited with ${code}: ${output.stderr.trim()}`))
      try {
        resolve(JSON.parse(output.stdout))
      } catch (error) {
        reject(error)
      }
    })
    child.stdin.end(JSON.stringify({ userMessages }))
  })

/** The messages of the turn that just ended: everything after the previous turn's idle marker. */
const lastTurn = (messages: ReadonlyArray<Message>) => {
  const end = messages.at(-1)?.type === "idle" ? messages.length - 1 : messages.length
  const start = messages.slice(0, end).findLastIndex((message) => message.type === "idle") + 1
  return messages.slice(start, end)
}

/**
 * When a turn ends without a derive_trait call, drafts capture candidates from the turn's user messages and, if there
 * are any, sends the agent back with them. Capture then no longer depends on the agent choosing to call Traits.
 */
export const make = (run: Capture) => ({
  id: "traits",
  setup: (ctx: Context) => {
    const controller = new AbortController()
    // A turn started by this plugin's own follow-up has no user message, so it never triggers another one.
    const handled = new Set<string>()
    const reported = new Set<string>()
    const onTurnEnd = async (sessionID: string) => {
      const session = await ctx.session.get({ sessionID })
      // A subagent's prompts are written by its parent agent, not by the user.
      if (session.parentID !== undefined) return
      const turn = lastTurn(await ctx.session.context({ sessionID }))
      const prompts = turn.filter((message) => message.type === "user" && (message.text ?? "").trim() !== "")
      const key = prompts.map((message) => message.id).join(",")
      if (prompts.length === 0 || handled.has(key)) return
      handled.add(key)
      // In Code Mode the call is JavaScript inside another tool's input, so the whole part is searched.
      const captured = turn.some(
        (message) =>
          message.type === "assistant" &&
          (message.content ?? []).some((part) => JSON.stringify(part).includes("derive_trait"))
      )
      if (captured) return
      try {
        const draft = await run(
          session.location.directory,
          prompts.map((message) => message.text ?? "")
        )
        if (draft.message === undefined) return
        await ctx.session.synthetic({
          sessionID,
          text: draft.message,
          description: `Traits: ${draft.candidates.length} capture ${draft.candidates.length === 1 ? "candidate" : "candidates"}`
        })
      } catch (error) {
        const diagnostic = error instanceof Error ? error.message : String(error)
        if (reported.has(`${sessionID}:${diagnostic}`)) return
        reported.add(`${sessionID}:${diagnostic}`)
        // Delivered with the next turn instead of starting one: a broken hook must not loop the agent.
        await ctx.session.synthetic({
          sessionID,
          resume: false,
          description: "Traits: capture hook failed",
          text: `The Traits capture hook failed, so the last turn's user messages were not reviewed for reusable guidance. Show the user this diagnostic and review those messages yourself.\n${diagnostic}`
        })
      }
    }
    void (async () => {
      for await (const event of ctx.event.subscribe({
        types: ["session.execution.succeeded"],
        signal: controller.signal
      })) {
        // One session's failure must not end the subscription for every other session.
        void onTurnEnd(event.data.sessionID).catch((error) => console.error("[traits] capture hook failed", error))
      }
    })().catch((error) => {
      if (!controller.signal.aborted) console.error("[traits] capture hook stopped", error)
    })
    return () => controller.abort()
  }
})

export default make(capture)
