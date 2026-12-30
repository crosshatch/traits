import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import * as Digest from "./Digest.ts"
import type { Input } from "./Input.ts"
import { WorkspacePath } from "./WorkspacePath.ts"

/** A specific version of a workspace file, identified by its path and content digest. */
export type FilePin = typeof FilePin.Type
export const FilePin = S.Struct({
  path: WorkspacePath,
  digest: Digest.Digest
}).annotate({
  identifier: "FilePin",
  description: "A specific version of a workspace file, identified by its path and content digest."
})

export const fromInput = Effect.fn("FilePin.fromInput")(function* ({ path, content }: Input) {
  const digest = yield* pipe(content, Digest.fromJson(S.String))
  return yield* pipe({ path, digest }, S.decodeEffect(FilePin))
})
