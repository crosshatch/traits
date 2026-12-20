import * as Cloudflare from "@alchemy.run/cloudflare"
import * as GitHub from "@alchemy.run/github"
import * as Alchemy from "alchemy"
import * as Output from "alchemy/Output"
import { Effect, Layer, String } from "effect"

export default Alchemy.Stack(
  "traits.sh",
  {
    providers: Layer.merge(Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage
    const env = yield* GitHub.GitHubEnv
    const site = yield* Cloudflare.Website.Vite(
      "Website",
      stage === "prod" ? { domain: "traits.sh" } : env?.pr !== undefined ? { domain: `pr-${env.pr}.traits.sh` } : {}
    )
    if (env !== undefined && env.pr !== undefined) {
      yield* GitHub.Comment("PreviewComment", {
        owner: env.owner,
        repository: env.repository,
        issueNumber: env.pr,
        body: site.url.pipe(
          Output.map((url) =>
            String.stripMargin(`
            |### traits.sh Preview
            |
            |Commit: ${env.sha}
            |
            |URL: ${url}
            `)
          )
        )
      })
    }
    return { url: site.url.as<string>() }
  })
)
