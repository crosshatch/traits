import { Effect, pipe, Schema as S } from "effect"

import * as Digest from "../schema/Digest.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { Input } from "./Input.ts"

export type FilePin = typeof FilePin.Type
export const FilePin = S.Struct({
  path: WorkspacePath,
  digest: Digest.Digest
}).annotate({
  description: "A specific version of a workspace file, identified by its path and content digest."
})

export const pin = Effect.fn("Input.pin")(function* ({ path, content }: Input) {
  const digest = yield* pipe(content, Digest.fromJson(S.String))
  return yield* pipe({ path, digest }, S.decodeEffect(FilePin))
})
