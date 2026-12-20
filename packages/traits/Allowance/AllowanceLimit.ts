import { Schema as S, SchemaTransformation, String } from "effect"

export type AllowanceLimit = typeof AllowanceLimit.Type
export const AllowanceLimit = S.Int.check(S.isGreaterThan(0))
  .pipe(S.brand("traits/Allowance/AllowanceLimit"))
  .annotate({
    description: "The tokens the decision model may consume in any seven days, counting input and output."
  })

const scales: Readonly<Record<string, number>> = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }

/** Accepts counts such as 250000, 250k or 2.5m and encodes them as whole tokens. */
export const AllowanceLimitFromString = S.Trim.check(
  S.isPattern(/^(?:\d+(?:\.\d+)?|\.\d+)[kmb]?$/iu, { message: "Expected a token count such as 500000, 500k or 2.5m." })
).pipe(
  S.decodeTo(
    AllowanceLimit,
    SchemaTransformation.transform({
      decode: (text) => {
        const scale = scales[String.toLowerCase(String.takeRight(text, 1))]
        return Math.round(scale === undefined ? Number(text) : Number(String.slice(text, 0, -1)) * scale)
      },
      encode: (tokens) => `${tokens}`
    })
  )
)
