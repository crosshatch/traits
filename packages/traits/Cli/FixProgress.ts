import { Clock, Console, Duration, Effect } from "effect"

import { Agent } from "../Agent/Agent.ts"
import * as Report from "../Report/index.ts"

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

export const summary = (before: Report.Report, after: Report.Report | undefined) => {
  const { violations, incomplete } = Report.counts(after)
  const result = `Violations before fixes: ${Report.counts(before).violations}. After: ${violations}.`
  return incomplete === 0 ? result : `${result} Verification incomplete (${count(incomplete, "unfinished check")}).`
}

export const run = Effect.fn("Cli.fixViolations")(function* (report: Report.Report) {
  const { violations, files } = Report.counts(report)
  if (violations === 0) return
  const prompt = yield* Report.toPrompt(report)
  const agent = yield* Agent
  const start = yield* Clock.currentTimeMillis
  const calls = { read: 0, search: 0, edit: 0 }
  const status = (label: string) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis
      const seconds = Math.floor((now - start) / 1000)
      const elapsed = seconds === 0 ? "0s" : Duration.format(Duration.seconds(seconds))
      const { read, search, edit } = calls
      const tools = read + search + edit === 0 ? "" : ` · Tool calls: read ${read} · search ${search} · edit ${edit}`
      yield* Console.error(`${label} (${elapsed})${tools}`)
    })
  yield* Console.error(`Running fix agent for ${count(violations, "violation")} across ${count(files, "file")}…`)
  yield* status("Fix agent running").pipe(Effect.delay("10 seconds"), Effect.forever, Effect.forkScoped)
  const result = yield* agent.run({
    permission: "edit",
    prompt,
    onTool: (activity) => {
      calls[activity]++
    }
  })
  yield* status("Fix agent finished")
  return result
}, Effect.scoped)
