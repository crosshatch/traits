import { Array, Function, pipe, Schema as S } from "effect"

import { TraitReference } from "../TraitSelection/TraitReference.ts"
import { dollars } from "../util/Dollars.ts"
import { Probability } from "../util/Probability.ts"
import type { Cap } from "./Budget.ts"
import { addTotals, noTotals, type Totals, TraitCheck, totalsOf, type Verdict } from "./TraitCheck.ts"
import { Usage } from "./Usage.ts"

/** Every trait's check against one file. */
export type FileReport = typeof FileReport.Type
export const FileReport = S.Struct({
  /** The file's path, relative to the workspace root. */
  file: S.String.annotateKey({ description: "The file's path, relative to the workspace root." }),
  /** The check of each trait against each segment of the file, in the order the traits were run and then of the segments. A trait whose match patterns leave the file out is left out. */
  checks: S.Array(TraitCheck).annotateKey({
    description:
      "The check of each trait against each segment of the file, in the order the traits were run and then of the segments. A trait whose match patterns leave the file out is left out."
  })
}).annotate({ description: "Every trait's check against one file." })

/** What a run found: each file's checks, the files that were skipped, and what it cost. */
export type Report = typeof Report.Type
export const Report = S.Struct({
  /** The probability at or above which a trait applies to what is checked, and below which its assertion counts as violated. */
  threshold: Probability.annotateKey({
    description:
      "The probability at or above which a trait applies to what is checked, and below which its assertion counts as violated."
  }),
  /** The traits that were run, in order. A trait with no assertion has nothing to check and is left out. */
  traits: S.Array(TraitReference).annotateKey({
    description: "The traits that were run, in order. A trait with no assertion has nothing to check and is left out."
  }),
  /** The files that were checked, in order. */
  files: S.Array(FileReport).annotateKey({ description: "The files that were checked, in order." }),
  /** The files that were not checked because they hold no text, such as binary and empty files. */
  skipped: S.Array(S.String).annotateKey({
    description: "The files that were not checked because they hold no text, such as binary and empty files."
  }),
  usage: Usage
}).annotate({ description: "What a run found: each file's checks, the files that were skipped, and what it cost." })

/** How many checks in a report came to each verdict. */
export const tally = (report: {
  readonly files: ReadonlyArray<{ readonly checks: ReadonlyArray<{ readonly verdict: Verdict }> }>
}): Readonly<Record<Verdict, number>> =>
  pipe(
    report.files,
    Array.flatMap(({ checks }) => checks),
    Array.reduce({ NotApplicable: 0, Holds: 0, Violated: 0, NotAssessed: 0 }, (counts, { verdict }) => ({
      ...counts,
      [verdict]: counts[verdict] + 1
    }))
  )

const caps: ReadonlyArray<Cap> = ["decision", "prelude", "total"]

const capNames: Readonly<Record<Cap, string>> = {
  decision: "decision cost cap (--stop-after-decision-cost)",
  prelude: "prelude cost cap (--stop-after-prelude-cost)",
  total: "total cost cap (--stop-after-cost)"
}

/** What one part of a run cost: nothing when it did nothing, and unreported when it did something without a cost. */
const partCost = (cost: number | undefined, done: number) =>
  cost === undefined ? (done === 0 ? dollars(0) : "unreported") : dollars(cost)

/** What a run cost, in all and by part, as far as it was reported. */
const costOf = (usage: (typeof Report.Encoded)["usage"]) =>
  usage.cost === undefined
    ? ""
    : ` Cost: ${dollars(usage.cost)} (decisions ${partCost(usage.decisionCost, usage.requests)}, preludes ${partCost(usage.preludeCost, usage.preludeTasks)}).`

type Judged = Pick<typeof TraitCheck.Encoded, "applies" | "holds" | "verdict">

/** What makes a check need attention: its assertion was found violated, with how likely it was to hold, or it was not assessed, with why, for a reason other than the run having reached its budget. What the budget left unasked is counted in the totals instead, since it can be most of a run and each says the same. None for a check that needs none. */
const attentionOf = ({ applies, holds, verdict }: Judged) => {
  if (verdict === "Violated" && holds?._tag === "Answered") {
    return holds
  }
  const unanswered = holds?._tag === "Unanswered" ? holds : applies?._tag === "Unanswered" ? applies : undefined
  return verdict === "NotAssessed" && unanswered !== undefined && unanswered.reason !== "OverBudget"
    ? unanswered
    : undefined
}

/** Whether a check needs attention, which makes it one of those a report's text lists. */
export const needsAttention = (check: Judged): boolean => attentionOf(check) !== undefined

/** The line a report's text gives a check, when it needs attention. */
const lineOf = (check: typeof TraitCheck.Encoded): ReadonlyArray<string> => {
  const { lines, trait } = check
  const attention = attentionOf(check)
  if (attention === undefined) {
    return []
  }
  const where =
    lines === undefined
      ? ""
      : lines.start === lines.end
        ? `, line ${lines.start}`
        : `, lines ${lines.start}-${lines.end}`
  return [
    attention._tag === "Answered"
      ? `  violated      ${trait}${where} (${attention.probability.toFixed(2)})`
      : `  not assessed  ${trait}${where}: ${attention.reason}, ${attention.description}`
  ]
}

/** The checks that need attention, by file, then the totals of the given ones, for a report that lists only some of the checks its run made. */
export const formatWith: {
  (totals: Totals): (report: typeof Report.Encoded) => string
  (report: typeof Report.Encoded, totals: Totals): string
} = Function.dual(2, (report: typeof Report.Encoded, totals: Totals): string => {
  const counts = totals.verdicts
  const files = Array.flatMap(report.files, ({ checks, file }) => {
    const lines = Array.flatMap(checks, lineOf)
    return Array.isReadonlyArrayNonEmpty(lines) ? [Array.join([file, ...lines], "\n")] : []
  })
  const { unasked } = totals
  const unaskedLines = Array.flatMap(caps, (cap) =>
    unasked[cap] > 0 ? [`Checks not asked, the run having reached its ${capNames[cap]}: ${unasked[cap]}.`] : []
  )
  const summary = Array.join(
    [
      `Files checked: ${report.files.length}, against ${report.traits.length} traits at a threshold of ${report.threshold}.`,
      `Checks: ${counts.Violated} violated, ${counts.NotAssessed} not assessed, ${counts.Holds} held, ${counts.NotApplicable} did not apply.`,
      ...(Array.isReadonlyArrayNonEmpty(report.skipped)
        ? [`Files skipped for holding no text: ${report.skipped.length}.`]
        : []),
      ...(unaskedLines.length > 0 ? [...unaskedLines, "Run again to carry on from here."] : []),
      `Requests: ${report.usage.requests}. Tokens: ${report.usage.inputTokens} in, ${report.usage.outputTokens} out.${report.usage.preludeTasks === 0 ? "" : ` Prelude tasks: ${report.usage.preludeTasks}${report.usage.preludeCosts === undefined ? "" : ` (costs: ${report.usage.preludeCosts.reported} reported by the agent, ${report.usage.preludeCosts.priced} priced from tokens, ${report.usage.preludeCosts.unpriced} unpriced)`}.`}${costOf(report.usage)} Answers remembered from earlier runs: ${report.usage.remembered}.`
    ],
    "\n"
  )
  return Array.join([...files, summary], "\n\n")
})

/** The checks that need attention, by file, then the totals. */
export const format = (report: typeof Report.Encoded): string =>
  formatWith(
    report,
    pipe(
      report.files,
      Array.flatMap(({ checks }) => checks),
      Array.reduce(noTotals, (total, check) => addTotals(total, totalsOf(check)))
    )
  )
