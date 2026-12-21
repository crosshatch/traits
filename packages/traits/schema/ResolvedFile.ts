import { Effect, Schema as S } from "effect"

import * as Pin from "./FilePin.ts"
import type { Input } from "./Input.ts"

/** The pin identifies the original source, even when parsing normalizes its content. */
export interface ResolvedFile<T> {
  readonly file: Pin.FilePin
  readonly content: T
}

export const ResolvedFile = <T extends S.Top>(content: T) => S.Struct({ file: Pin.FilePin, content })

export const resolve = <T, E, R>(parse: (input: Input) => Effect.Effect<T, E, R>) =>
  Effect.fn("Input.resolve")(function* (input: Input) {
    const content = yield* parse(input)
    const file = yield* Pin.pin(input)
    return { file, content } satisfies ResolvedFile<T>
  })
