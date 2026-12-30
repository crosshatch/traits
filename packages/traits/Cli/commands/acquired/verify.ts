import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"

import * as Acquisition from "../../../Acquisition/index.ts"
import { GitFiles } from "../../../Git/index.ts"

export const verify = Command.make("verify").pipe(
  Command.withDescription(
    "Checks, before a commit, that rulings staged in traits-lock.json are on traits a fresh clone would get. Fails when the staged rulings on a submodule's traits differ from the last commit's while that submodule has uncommitted changes, has a commit checked out that is not staged, or has one that is on none of its remote branches. Reads only local Git state, without the model or the network, so it suits a pre-commit hook."
  ),
  Command.withHandler(() => Acquisition.verify.pipe(Effect.withSpan("Cli.Acquisition.Verify"))),
  Command.provide(GitFiles.layer)
)
