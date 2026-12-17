import { Context, Deferred, Effect, Layer, Schema as S, Semaphore, String } from "effect"
import { type McpSchema, McpServer } from "effect/ai"

import { Budget } from "../../schema/Budget.ts"

export class BudgetDeclinedError extends S.TaggedError<BudgetDeclinedError>()("BudgetDeclinedError", {}) {
  override get message() {
    return "No budget was approved for this session, so nothing was evaluated."
  }
}

export class BudgetInit extends Context.Service<
  BudgetInit,
  Effect.Effect<Budget, BudgetDeclinedError, McpSchema.McpServerClient>
>()("traits/Mcp/Elicitations/BudgetInit") {}

const request = McpServer.elicit({
  message: String.stripMargin(`
  | Run trait evaluations?
  |
  | Set the budget for this session. Once it is spent, evaluations ask the model nothing more, and what was not asked is left not assessed.
  |
  | This will consume your Crosshatch credits.
  `),
  schema: S.Struct({
    budget: Budget.annotate({
      title: "Budget (US dollars)",
      description: "The spend, in US dollars, after which evaluations in this session ask the model nothing more."
    })
  })
}).pipe(
  Effect.mapBoth({
    onSuccess: ({ budget }) => budget,
    onFailure: () => BudgetDeclinedError.make({})
  }),
  Effect.withSpan("BudgetInit.request")
)

export const layer = Layer.effect(
  BudgetInit,
  Effect.gen(function* () {
    const deferred = yield* Deferred.make<Budget>()
    const semaphore = yield* Semaphore.make(1)
    const init = semaphore.withPermit(
      Effect.gen(function* () {
        if (yield* Deferred.isDone(deferred)) {
          return
        }
        const budget = yield* request
        yield* Deferred.succeed(deferred, budget)
      })
    )
    return Effect.andThen(init, Deferred.await(deferred))
  })
)
