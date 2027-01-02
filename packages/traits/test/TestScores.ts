/** Construct the three-way model output for a test's desired score pair. */
export const probabilities = (applicability: number, conformance = 0) => ({
  conforming: applicability * conformance,
  violating: applicability * (1 - conformance),
  "not-applicable": 1 - applicability
})

/** Encoded fixtures can include deliberately invalid scores for schema tests. */
export const make = (applicability: number, conformance = 0) => ({
  applicability,
  ...(applicability !== 0 && { conformance }),
  probabilities: probabilities(applicability, conformance)
})
