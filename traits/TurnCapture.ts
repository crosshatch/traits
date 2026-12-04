import { Array, Effect, FileSystem, Layer, Path, pipe, Schema as S, String } from "effect"
import { FetchHttpClient } from "effect/http"

import * as Capture from "./_util/Capture.ts"
import * as CaptureCandidate from "./CaptureCandidate.ts"
import * as ProjectPaths from "./ProjectPaths.ts"
import * as Trait from "./Trait.ts"
import * as TraitsConfig from "./TraitsConfig.ts"
import * as TraitsConfigProvider from "./TraitsConfigProvider.ts"
import * as TraitsHttpClient from "./TraitsHttpClient.ts"

export type TurnCapture = typeof TurnCapture.Type
export const TurnCapture = S.Struct({
  candidates: S.Array(CaptureCandidate.CaptureCandidate),
  message: S.String.pipe(S.optional).annotate({
    description: "What to send the agent back with. Absent when nothing was drafted."
  })
})

/**
 * Drafts capture candidates for a finished turn outside the MCP server, so a harness hook can enforce capture
 * when the agent made no Traits call at all.
 */
export const draft = Effect.fn("TurnCapture.draft")(function* (userMessages: ReadonlyArray<string>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { traitsDirectory } = yield* ProjectPaths.ProjectPaths
  const entries = yield* fs.readDirectory(traitsDirectory)
  // Stored traits only let drafts target existing names, so an unreadable file is skipped; the server reports it.
  const traits = yield* Effect.forEach(
    Array.filter(entries, String.endsWith(".md")),
    (name) => {
      const file = path.join(traitsDirectory, name)
      return fs.readFileString(file).pipe(
        Effect.flatMap((text) => Trait.parse(text, file)),
        Effect.option
      )
    },
    { concurrency: "unbounded" }
  ).pipe(Effect.map(Array.getSomes))
  const candidates = yield* CaptureCandidate.extract(userMessages, traits)
  return TurnCapture.make({
    candidates,
    ...(Array.isReadonlyArrayNonEmpty(candidates) ? { message: Capture.followUp(candidates) } : {})
  })
})

/** The configured models and project paths, without the trait index a one-shot draft never opens. */
export const layer = pipe(
  TraitsConfig.layer,
  Layer.provide(TraitsConfigProvider.layer),
  Layer.provideMerge(ProjectPaths.layer),
  Layer.provide(TraitsHttpClient.layer.pipe(Layer.provide(FetchHttpClient.layer)))
)
