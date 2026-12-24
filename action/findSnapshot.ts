import { CredentialsFromEnv } from "@distilled.cloud/github"
import { listArtifactsForRepo } from "@distilled.cloud/github/actions"
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Config, Console, Effect, FileSystem, Option, Schema as S, Stream } from "effect"
import { FetchHttpClient } from "effect/http"

/** Reports the run that uploaded the newest snapshot of decisions, which GitHub lists first. Runs of forks are never trusted. */
Effect.gen(function* () {
  const [owner, , repo] = yield* Config.schema(
    S.TemplateLiteralParser([S.NonEmptyString, "/", S.NonEmptyString]),
    "GITHUB_REPOSITORY"
  )
  const name = yield* Config.NonEmptyString("SNAPSHOT_NAME")
  const newest = yield* listArtifactsForRepo.items({ owner, repo, name, per_page: 1 }).pipe(
    Stream.filter(
      ({ expired, workflow_run }) =>
        !expired &&
        workflow_run?.id !== undefined &&
        workflow_run.repository_id !== undefined &&
        workflow_run.repository_id === workflow_run.head_repository_id
    ),
    Stream.runHead
  )
  const run = Option.flatMapNullishOr(newest, ({ workflow_run }) => workflow_run?.id)
  if (Option.isNone(run)) return
  const fs = yield* FileSystem.FileSystem
  const output = yield* Config.NonEmptyString("GITHUB_OUTPUT")
  yield* fs.writeFileString(output, `run-id=${run.value}\n`, { flag: "a" })
}).pipe(
  Effect.provide(CredentialsFromEnv),
  Effect.timeout("1 minute"),
  Effect.catch((cause) =>
    Console.error(
      `::warning::Could not look up saved decisions, so this run starts without them. The token needs the actions: read permission. ${String(cause)}`
    )
  ),
  Effect.provide([FetchHttpClient.layer, NodeServices.layer]),
  NodeRuntime.runMain
)
