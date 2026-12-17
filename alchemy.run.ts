import * as Axiom from "@alchemy.run/axiom"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as GitHub from "@alchemy.run/github"
import * as Alchemy from "alchemy"
import * as Output from "alchemy/Output"
import { Effect, Layer, String } from "effect"

import RelayWorker from "./traits.sh/RelayWorker.ts"

export default Alchemy.Stack(
  "traits.sh",
  {
    providers: Layer.mergeAll(Axiom.providers(), Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage
    const env = yield* GitHub.GitHubEnv
    const site = yield* Cloudflare.Website.Vite("Website", {
      ...(stage === "prod"
        ? { domain: "traits.sh" }
        : env?.pr !== undefined
          ? { domain: `pr-${env.pr}.traits.sh` }
          : {}),
      rootDir: "traits.sh"
    })
    if (env !== undefined && env.pr !== undefined) {
      yield* GitHub.Comment("PreviewComment", {
        owner: env.owner,
        repository: env.repository,
        issueNumber: env.pr,
        body: site.url.pipe(
          Output.map((url) => {
            const body = String.stripMargin(`
            |### traits.sh Preview
            |
            |Commit: ${env.sha}
            |
            |URL: ${url}
            `)
            return body
          })
        )
      })
    }
    if (stage === "prod") {
      yield* RelayWorker
    }
    return { url: site.url.as<string>() }
  })
)
