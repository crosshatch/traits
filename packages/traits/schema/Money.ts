import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as SchemaParser from "effect/SchemaParser"
import * as SchemaTransformation from "effect/SchemaTransformation"

const scale = 1_000_000_000
export const roundNanodollars = (amount: number) => Math.round(amount * scale)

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

/** USD encoded as an exact integer number of nanodollars. */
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

/** Round reported charges to the storage precision. Only an explicit zero is free. */
export const reportedCost = (cost: number) => {
  if (!Number.isFinite(cost) || cost < 0) {
    return Effect.undefined
  }
  return fromNanodollarsEffect(cost === 0 ? 0 : Math.max(1, roundNanodollars(cost))).pipe(
    Effect.orElseSucceed(() => undefined)
  )
}

/** Format a reported charge to at least micro-dollar precision. */
// oxlint-disable-next-line typescript/unbound-method -- Intl.NumberFormat returns a bound format function.
export const formatCost = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 6,
  maximumFractionDigits: 9
}).format
