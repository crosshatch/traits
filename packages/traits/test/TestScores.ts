import { scoresFromProbabilities } from "../Assessment/index.ts"

/** Construct the three-way model output for a test's desired score pair. */
export const make = (applicability: number, conformance = 0) =>
  scoresFromProbabilities({
    conforming: applicability * conformance,
    violating: applicability * (1 - conformance),
    "not-applicable": 1 - applicability
  })

export const applicable = (conformance: number) => ({ ...make(1, conformance), conformance })
