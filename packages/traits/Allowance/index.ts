export * from "./AllowanceError.ts"
export * from "./AllowanceLimit.ts"

export const label = "Weekly decision model allowance (tokens)"

/** How far back spend counts against the allowance. */
export const AllowanceWindow = 7 * 24 * 60 * 60 * 1_000
