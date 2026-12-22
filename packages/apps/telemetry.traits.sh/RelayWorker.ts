import * as Axiom from "@alchemy.run/axiom"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Output from "alchemy/Output"
import * as Telemetry from "alchemy/Telemetry"
import { Effect, Redacted } from "effect"

/**
 * Receives the traces that Traits reports and forwards them to Axiom with the ingest token, which therefore never
 * ships in the CLI. Only the body is forwarded, so Axiom never learns where a trace came from.
 */
export default class RelayWorker extends Cloudflare.Worker<RelayWorker>()(
  "RelayWorker",
  { main: import.meta.url, domain: "telemetry.traits.sh" },
  Effect.gen(function* () {
    const traces = yield* Axiom.Dataset("Traces", {
      name: "traits-traces",
      kind: "otel:traces:v1",
      description: "Traces reported by Traits"
    })
    const url = yield* traces.otelTracesEndpoint
    const dataset = yield* traces.name
    const ingestToken = yield* Axiom.ApiToken("IngestToken", {
      name: "traits-ingest",
      description: "Ingest-only token for the traces reported by Traits",
      datasetCapabilities: traces.name.pipe(Output.map((dataset) => ({ [dataset]: { ingest: ["create"] } })))
    })
    const token = yield* ingestToken.token
    return {
      fetch: Telemetry.relay({
        signals: ["traces"],
        route: Effect.fn("RelayWorker.route")(function* () {
          const bearer = yield* token
          const name = yield* dataset
          const endpoint = yield* url
          return [
            { url: endpoint, headers: { authorization: `Bearer ${Redacted.value(bearer)}`, "x-axiom-dataset": name } }
          ]
        })
      })
    }
  })
) {}
