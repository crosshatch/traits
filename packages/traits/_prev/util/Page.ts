export interface Page<T> {
  readonly offset: number
  readonly maxCount: number
  readonly items: T
}
