import { Effect, Schema as S, SchemaParser, SchemaTransformation, String } from "effect"

export const Unlimited = -1
const scale = 1_000_000_000
const roundNanodollars = (amount: number) => Math.round(amount * scale)

/** US dollars, representable as a nonnegative whole number of nanodollars. */
export type Usd = typeof Usd.Type
export const Usd = S.Finite.check(
  S.isGreaterThanOrEqualTo(0),
  S.makeFilter(
    (value) => {
      const units = roundNanodollars(value)
      return (
        (Number.isSafeInteger(units) && units / scale === value) || "Expected USD with at most nine decimal places."
      )
    },
    {
      identifier: "NanodollarPrecision",
      title: "Nanodollar precision",
      description: "A USD amount with at most nine decimal places."
    }
  )
).pipe(S.brand("traits/schema/Usd"))

/** A USD spending limit or -1 for explicitly unlimited spending. */
export type UsdLimit = typeof UsdLimit.Type
export const UsdLimit = S.Union([Usd, S.Literal(Unlimited)])

export const toNanodollars = (amount: UsdLimit) => (amount === Unlimited ? Unlimited : roundNanodollars(amount))

/** USD encoded as an exact integer number of nanodollars in SQLite. */
export const UsdFromNanodollars = S.Int.check(
  S.makeFilter((units) => roundNanodollars(units / scale) === units || "Expected an exact USD amount.", {
    identifier: "ExactNanodollars",
    title: "Exact nanodollars",
    description: "A whole number of nanodollars that converts to USD and back unchanged."
  })
).pipe(
  S.decodeTo(
    Usd,
    SchemaTransformation.transform({
      decode: (units) => units / scale,
      encode: roundNanodollars
    })
  )
)

export const fromNanodollarsEffect = SchemaParser.decodeEffect(UsdFromNanodollars)

/** A USD spending limit as SQLite stores it: -1 for unlimited, otherwise nanodollars. */
export const UsdLimitFromNanodollars = S.Union([S.Literal(Unlimited), UsdFromNanodollars])

/** Round reported charges to the storage precision. Only an explicit zero is free. */
export const reportedCost = (cost: number | undefined) => {
  if (cost === undefined || !Number.isFinite(cost) || cost < 0) {
    return Effect.undefined
  }
  return fromNanodollarsEffect(cost === 0 ? 0 : Math.max(1, roundNanodollars(cost))).pipe(
    Effect.orElseSucceed(() => undefined)
  )
}

/** Add in storage units so decimal top-ups do not accumulate floating-point error. */
export const increase = Effect.fnUntraced(function* (limit: UsdLimit | undefined, amount: UsdLimit) {
  if (amount === Unlimited || limit === Unlimited) {
    return Unlimited
  }
  if (limit === undefined) {
    return amount
  }
  return yield* fromNanodollarsEffect(toNanodollars(limit) + toNanodollars(amount))
})

export const UsdLimitFromString = S.Trim.check(
  S.isPattern(/^(?:-1|(?:\d+(?:\.\d{1,9})?|\.\d{1,9}))$/u, {
    message: "Expected a USD amount such as 2.50, or -1 for no limit."
  })
).pipe(
  S.decodeTo(
    UsdLimit,
    SchemaTransformation.transform({
      decode: Number,
      encode: (amount) => String.replace(amount.toFixed(9), /\.?0+$/u, "")
    })
  )
)

const currency = { style: "currency", currency: "USD", maximumFractionDigits: 9 } as const

// oxlint-disable-next-line typescript/unbound-method -- Intl.NumberFormat returns a bound format function.
export const format = new Intl.NumberFormat("en-US", currency).format

/** Format a reported charge to at least micro-dollar precision. */
// oxlint-disable-next-line typescript/unbound-method -- Intl.NumberFormat returns a bound format function.
export const formatCost = new Intl.NumberFormat("en-US", { ...currency, minimumFractionDigits: 6 }).format
