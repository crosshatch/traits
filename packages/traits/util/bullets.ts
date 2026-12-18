import { Array, pipe } from "effect"

/** Writes the items as a Markdown list, one to a line. */
export const bullets = (items: ReadonlyArray<string>) =>
  pipe(
    items,
    Array.map((item) => `- ${item}`),
    Array.join("\n")
  )
