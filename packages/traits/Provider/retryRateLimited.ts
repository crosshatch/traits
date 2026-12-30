import * as AiError from "effect/ai/AiError"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Schedule from "effect/Schedule"

/** The longest wait a provider can ask for before the request fails instead, such as for a daily limit. */
// oxlint-disable-next-line custom/no-single-use-module-bindings -- Names a documented limit, as a literal constant would.
const maxRetryAfter = Duration.minutes(1)

const rateLimitBackoff = Schedule.exponential("1 second").pipe(
  Schedule.jittered,
  Schedule.modifyDelay((step) => {
    const retryAfter = AiError.isAiError(step.input) ? step.input.retryAfter : undefined
    return step.duration.pipe(Duration.max(retryAfter ?? Duration.zero), Effect.succeed)
  })
)

/** Waits as long as the provider asks, and at least about 1, 2, 4, 8, then 16 seconds, before failing. */
export const retryRateLimited = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.retry(effect, {
    times: 5,
    while: (error) =>
      AiError.isAiError(error) &&
      error.reason._tag === "RateLimitError" &&
      Duration.isLessThanOrEqualTo(error.retryAfter ?? Duration.zero, maxRetryAfter),
    schedule: rateLimitBackoff
  })
