import { Console, Effect, Record } from "effect"

import * as Report from "../../../Report/index.ts"
import { formatCount } from "../../../util/formatCount.ts"

export const printReport = Effect.fnUntraced(function* (report: Report.Report, compact: boolean) {
  const { inconclusive, ...findings } = report
  if (!compact || inconclusive === undefined) return yield* Report.render(report).pipe(Effect.flatMap(Console.log))
  if (findings.files.length > 0) yield* Report.render(findings).pipe(Effect.flatMap(Console.log))
  const groups = Record.values(inconclusive)
  let segments = 0
  for (const group of groups) segments += group.segments.length
  yield* Console.log(
    `${formatCount(segments, "inconclusive segment")} across ${formatCount(groups.length, "trait")}. Use --verbose for details.`
  )
})
