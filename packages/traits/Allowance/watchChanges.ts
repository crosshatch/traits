import { Effect, Sink, Stream } from "effect"

import * as Database from "../Database/index.ts"
import { emitAtDeadlines } from "../util/emitAtDeadlines.ts"
import { watchFileChanges } from "../util/watchFileChanges.ts"
import { nextExpiry } from "./AllowanceStore.ts"

/** Recheck availability after writes and each expiry while blocked, since missing prices can clear before funds return. */
export const watchChanges = Effect.gen(function* () {
  const { $client } = yield* Database.Database
  return watchFileChanges($client.config.filename).pipe(
    // Start the expiry timer even if watching fails. Only debounce subsequent writes.
    Stream.ignore,
    Stream.peel(Sink.take<void>(1)),
    Effect.map(([, writes]) => writes.pipe(Stream.debounce("100 millis"), Stream.prepend([undefined]))),
    Stream.unwrap,
    Stream.switchMap(() => emitAtDeadlines(nextExpiry).pipe(Stream.ignore))
  )
})
