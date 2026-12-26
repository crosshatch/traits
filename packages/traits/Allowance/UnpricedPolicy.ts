import { Schema as S } from "effect"

/** How to handle missing provider prices under a finite USD allowance. */
export type UnpricedPolicy = typeof UnpricedPolicy.Type
export const UnpricedPolicy = S.Literals(["block", "warn"]).annotate({
  description:
    "Block further requests when a price is missing, or warn and count only known costs. With warn, actual charges may exceed the limit."
})

export const unpricedWarning =
  "Some provider prices are missing. Only known costs count toward the weekly USD limit. Actual charges may exceed it."
