import * as Axiom from "@alchemy.run/axiom"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect, Layer } from "effect"

import PackageJson from "./package.json" with { type: "json" }
import RelayWorker from "./RelayWorker.ts"

export default Alchemy.Stack(
  PackageJson.name,
  {
    // oxlint-disable-next-line effecttsgo/layer-merge-all-with-dependencies -- Alchemy.Stack provides HttpClient to every provider.
    providers: Layer.mergeAll(Axiom.providers(), Cloudflare.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    // Only production owns the public route and the shared Axiom dataset.
    if ((yield* Alchemy.Stage) === "prod") {
      yield* RelayWorker
    }
  })
)
