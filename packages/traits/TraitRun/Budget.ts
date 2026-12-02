import { Context, Effect, Function, Ref, Schema as S } from "effect"

import { dollars } from "../util/Dollars.ts"

/** The two parts of a run that cost: the requests that ask the model for decisions, and the tasks of the agent that carries out preludes. */
export type Part = "decision" | "prelude"

/** What a cap covers: one part of a run, or the whole run. */
export const Cap = S.Literals(["decision", "prelude", "total"])
export type Cap = typeof Cap.Type

/** The costs, in US dollars, after which a run does no more of what each covers: decision requests, prelude tasks, or either. Each needs a provider, or an agent, that reports what it costs. Work already under way when a cap is reached is finished, so a run may cost somewhat more. A cap that is omitted sets no limit. */
export interface Budget {
  readonly decision?: number | undefined
  readonly prelude?: number | undefined
  readonly total?: number | undefined
}

/** What one part of a run has cost so far, as its provider's responses, or its agent's replies, report it. */
interface Spent {
  readonly cost: number
  /** Whether something was done without reporting its cost, after which a cap that covers it cannot be kept. */
  readonly unpriced: boolean
}

/** A run's budget, and what each part has cost so far. */
interface Spending {
  readonly budget: Budget
  readonly spent: Ref.Ref<Readonly<Record<Part, Spent>>>
}

const nothing: Spent = { cost: 0, unpriced: false }

/** A budget with nothing yet spent of it. */
export const spendingOf = Effect.fnUntraced(function* (budget: Budget) {
  const spent = yield* Ref.make<Readonly<Record<Part, Spent>>>({ decision: nothing, prelude: nothing })
  return { budget, spent } satisfies Spending
})

/** The budget the questions of a run are asked within, and what has become of it; none when the run has no budget. */
export const CurrentSpending = Context.Reference<Spending | undefined>("traits/TraitRun/Budget/CurrentSpending", {
  defaultValue: () => undefined
})

const names: Readonly<Record<Cap, string>> = {
  decision: "decision cost cap",
  prelude: "prelude cost cap",
  total: "total cost cap"
}

/** What has been done that a cap stops, for its reason. */
const what: Readonly<Record<Cap, string>> = {
  decision: "the decision requests",
  prelude: "the prelude tasks",
  total: "the run"
}

/** The cap that stops more of this part of the run, and why; none while every cap that covers it is still to be reached. The part's own cap is looked at first. */
const stopped = (
  part: Part,
  budget: Budget,
  spent: Readonly<Record<Part, Spent>>
): { readonly cap: Cap; readonly reason: string } | undefined => {
  const whole: Spent = {
    cost: spent.decision.cost + spent.prelude.cost,
    unpriced: spent.decision.unpriced || spent.prelude.unpriced
  }
  const done = part === "decision" ? "It was not asked" : "Its prelude was not started, so it was not asked"
  const caps: ReadonlyArray<readonly [Cap, number | undefined, Spent]> = [
    [part, budget[part], spent[part]],
    ["total", budget.total, whole]
  ]
  for (const [cap, max, sofar] of caps) {
    if (max === undefined) {
      continue
    }
    if (sofar.unpriced) {
      return {
        cap,
        reason: `${done}: ${what[cap]} reported no cost, so the ${names[cap]} of ${dollars(max)} could not be kept.`
      }
    }
    if (sofar.cost >= max) {
      return {
        cap,
        reason: `${done}: ${what[cap]} had cost ${dollars(sofar.cost)} by then, which reached the ${names[cap]} of ${dollars(max)}.`
      }
    }
  }
  return undefined
}

/** Something was not done because the run had reached a cap of its budget. */
export class OverBudget extends S.TaggedError<OverBudget>()("OverBudget", {
  /** The cap that was reached. */
  cap: Cap.annotateKey({ description: "The cap that was reached." }),
  /** Why nothing more is done. */
  reason: S.String.annotateKey({ description: "Why nothing more is done." })
}) {
  override get message() {
    return this.reason
  }
}

/** Does something that costs, a decision request or a prelude task, unless a cap that covers its part of the run has been reached, in which case it fails with which cap and why. A run with no budget does everything. What it is said to have cost is then added to what its part has cost, and something said to cost nothing that can be told leaves the caps that cover its part unable to be kept. */
export const within: {
  <A>(
    part: Part,
    costOf: (done: A) => number | undefined
  ): <E, R>(costly: Effect.Effect<A, E, R>) => Effect.Effect<A, E | OverBudget, R>
  <A, E, R>(
    costly: Effect.Effect<A, E, R>,
    part: Part,
    costOf: (done: A) => number | undefined
  ): Effect.Effect<A, E | OverBudget, R>
} = Function.dual(3, <A, E, R>(costly: Effect.Effect<A, E, R>, part: Part, costOf: (done: A) => number | undefined) =>
  Effect.gen(function* () {
    const spending = yield* CurrentSpending
    if (spending === undefined) {
      return yield* costly
    }
    const spent = yield* Ref.get(spending.spent)
    const stop = stopped(part, spending.budget, spent)
    if (stop !== undefined) {
      return yield* OverBudget.make(stop)
    }
    const done = yield* costly
    const cost = costOf(done)
    yield* Ref.update(spending.spent, (spent) => ({
      ...spent,
      [part]:
        cost === undefined ? { ...spent[part], unpriced: true } : { ...spent[part], cost: spent[part].cost + cost }
    }))
    return done
  })
)
