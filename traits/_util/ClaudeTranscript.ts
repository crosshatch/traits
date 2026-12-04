import { Array, Option, pipe, Schema as S, String } from "effect"

const Block = S.Struct({
  type: S.String,
  text: S.String.pipe(S.optional),
  name: S.String.pipe(S.optional)
})

const Entry = S.Struct({
  type: S.String,
  isMeta: S.Boolean.pipe(S.optional),
  isSidechain: S.Boolean.pipe(S.optional),
  message: S.Struct({ content: S.Union([S.String, S.Array(Block)]) }).pipe(S.optional)
}).pipe(S.fromJsonString)

type Entry = typeof Entry.Type

/** The text a person typed, as opposed to tool results, which Claude Code also records as user entries. */
const prompt = (entry: Entry): Option.Option<string> => {
  if (entry.type !== "user" || entry.isMeta === true || entry.isSidechain === true) return Option.none()
  const content = entry.message?.content
  if (content === undefined) return Option.none()
  if (typeof content === "string") return Option.some(content)
  if (Array.some(content, (block) => block.type === "tool_result")) return Option.none()
  return Option.some(
    pipe(
      content,
      Array.map((block) => block.text ?? ""),
      Array.join("\n")
    )
  )
}

export interface Turn {
  readonly userMessages: ReadonlyArray<string>
  /** Whether the agent called derive_trait after the turn's prompt. */
  readonly captured: boolean
}

/**
 * Reads the turn a Stop hook is ending from a Claude Code JSONL transcript: the last prompt the user typed and what
 * the agent did after it. Lines that are not conversation entries are ignored.
 */
export const lastTurn = (transcript: string): Turn => {
  const entries = pipe(
    transcript,
    String.split("\n"),
    Array.map((line) => pipe(line, S.decodeOption(Entry))),
    Array.getSomes
  )
  return pipe(
    entries,
    Array.findLastIndex((entry) => Option.isSome(prompt(entry))),
    Option.match({
      onNone: () => ({ userMessages: [], captured: false }),
      onSome: (start) => ({
        userMessages: pipe(entries, Array.get(start), Option.flatMap(prompt), Option.toArray),
        captured: pipe(
          entries,
          Array.drop(start),
          Array.some((entry) => {
            const content = entry.message?.content
            return (
              entry.type === "assistant" &&
              typeof content !== "string" &&
              Array.some(
                content ?? [],
                (block) => block.type === "tool_use" && pipe(block.name ?? "", String.endsWith("derive_trait"))
              )
            )
          })
        )
      })
    })
  )
}
