import * as Option from "effect/Option"
import * as String from "effect/String"

/** Whether cutting the text at this index would split a CRLF line break or a surrogate pair. */
export const splitsPair = (text: string, at: number) =>
  (text[at - 1] === "\r" && text[at] === "\n") || Option.getOrElse(String.codePointAt(text, at - 1), () => 0) > 0xffff
