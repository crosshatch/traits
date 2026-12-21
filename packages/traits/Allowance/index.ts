import { Schema as S } from "effect"

export * from "./AllowanceError.ts"

/** How to handle missing provider prices under a finite USD allowance. */
export type UnpricedPolicy = typeof UnpricedPolicy.Type
export const UnpricedPolicy = S.Literals(["block", "warn"]).annotate({
  description:
    "Block further requests when a price is missing, or warn and count only known costs. With warn, actual charges may exceed the limit."
})

export const unpricedWarning =
  "Some provider prices are missing. Only known costs count toward the weekly USD limit. Actual charges may exceed it."

export const label = "Weekly decision model allowance (USD) or -1 for no limit"

/** How far back spend counts against the allowance. */
export const AllowanceWindow = 7 * 24 * 60 * 60 * 1_000
