import * as Axiom from "@alchemy.run/axiom"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import PackageJson from "./package.json" with { type: "json" }
import RelayWorker from "./RelayWorker.ts"
import { UsageDashboard } from "./UsageDashboard.ts"

export default Alchemy.Stack(
  PackageJson.name,
  {
    // oxlint-disable-next-line effecttsgo/layer-merge-all-with-dependencies -- Alchemy.Stack provides HttpClient to every provider.
    providers: Layer.mergeAll(Axiom.providers(), Cloudflare.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    // Only production owns the public route, the shared Axiom dataset and its dashboard.
    if ((yield* Alchemy.Stage) === "prod") {
      yield* RelayWorker
      yield* UsageDashboard
    }
  })
)
