import * as Axiom from "@alchemy.run/axiom"

/** Holds the traces that Traits reports. */
export const Traces = Axiom.Dataset("Traces", {
  name: "traits-traces",
  kind: "otel:traces:v1",
  description: "Traces reported by Traits",
  retentionDays: 0,
  useRetentionPeriod: false
})
