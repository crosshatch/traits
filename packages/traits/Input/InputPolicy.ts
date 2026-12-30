import * as Context from "effect/Context"

/** The size past which a file is checked only when the oversized setting of traits.json covers it. */
export class InputPolicy extends Context.Reference<{
  readonly maxBytes: number
}>("traits/Input/InputPolicy", {
  defaultValue: () => ({ maxBytes: 128 * 1024 })
}) {}
