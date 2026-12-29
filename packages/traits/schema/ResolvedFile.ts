import { Schema as S } from "effect"

import * as Pin from "./FilePin.ts"

/** The pin is of the file's source unless its resolver pins it by something else, as a trait is by its criteria. */
export interface ResolvedFile<T> {
  readonly pin: Pin.FilePin
  readonly content: T
}

export const ResolvedFile = <T extends S.Top>(content: T) => S.Struct({ pin: Pin.FilePin, content })
