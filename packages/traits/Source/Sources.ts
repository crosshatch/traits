import { Context, Schema as S, type Effect } from "effect"

import type { Source } from "./Source.ts"
import { SourceName } from "./SourceName.ts"

export class Sources extends Context.Service<
  Sources,
  {
    readonly all: Effect.Effect<Readonly<Record<SourceName, Source>>>
    readonly get: (sourceName: SourceName) => Effect.Effect<Source, SourceNotFoundError>
  }
>()("traits/Source/Sources") {}

export class SourceNotFoundError extends S.TaggedError<SourceNotFoundError>()("SourceNotFoundError", {
  sourceName: SourceName
}) {
  override get message() {
    return `The profile has no source named ${this.sourceName}.`
  }
}
