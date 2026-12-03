import type { Array } from "effect"

export interface Page<T> {
  readonly items: Array.NonEmptyReadonlyArray<T>
}

export interface PageParams {
  readonly count?: number | undefined
  readonly offset?: number | undefined
}
