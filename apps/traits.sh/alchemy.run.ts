import * as Cloudflare from "@alchemy.run/cloudflare"
import * as GitHub from "@alchemy.run/github"
import * as Alchemy from "alchemy"
import * as Output from "alchemy/Output"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"

import PackageJson from "./package.json" with { type: "json" }

export default Alchemy.Stack(
  PackageJson.name,
  {
    providers: Layer.merge(Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage
    const env = yield* GitHub.GitHubEnv
    const site = yield* Cloudflare.Website.Vite("Website", {
      ...Match.value({ stage, pr: env?.pr }).pipe(
        Match.when({ stage: "prod" }, () => ({ domain: "traits.sh" })),
        Match.when({ pr: Predicate.isNotUndefined }, (target) => ({ domain: `pr-${target.pr}.traits.sh` })),
        Match.orElse(() => ({}))
      ),
      assets: { notFoundHandling: "404-page" }
    })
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
