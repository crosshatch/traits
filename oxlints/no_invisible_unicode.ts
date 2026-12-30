import { pipe } from "effect/Function"
import * as Number from "effect/Number"
import * as Option from "effect/Option"
import * as String from "effect/String"
import { defineRule } from "vite-plus/lint/plugins"

type Kind = "bidi" | "invisible" | "tag"

const zeroWidthNonJoiner = 0x20_0c
const zeroWidthJoiner = 0x20_0d
const byteOrderMark = 0xfe_ff
const lastAscii = 0x7f

const candidates =
  /[\u115F\u1160\u180E\u200B-\u200D\u202A-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0]|[\u{E0000}-\u{E007F}]/gu
const joinable = /^[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u20E3]$/u
const characterBefore = /(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S])$/u
const characterAfter = /^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S])/u

const isBidi = (codePoint: number): boolean =>
  Number.between(codePoint, { minimum: 0x20_2a, maximum: 0x20_2e }) ||
  Number.between(codePoint, { minimum: 0x20_66, maximum: 0x20_69 })

function kindOf(codePoint: number): Kind {
  if (isBidi(codePoint)) {
    return "bidi"
  }
  return codePoint >= 0xe_00_00 ? "tag" : "invisible"
}

const isJoinable = (character: string): boolean =>
  Option.exists(pipe(character, String.codePointAt(0)), (codePoint) => codePoint > lastAscii) &&
  joinable.test(character)

const neighbor = (text: string, pattern: RegExp): string =>
  pipe(
    text,
    String.match(pattern),
    Option.flatMap((match) => Option.fromNullishOr(match[0])),
    Option.getOrElse(() => "")
  )

const hex = (codePoint: number): string =>
  `U+${pipe(codePoint.toString(16), String.toUpperCase, String.padStart(4, "0"))}`

/** Flag invisible, bidirectional and tag Unicode characters that make source read differently than it runs. */
export const noInvisibleUnicode = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow bidirectional controls, zero-width characters, filler characters and Unicode tag characters in source files."
    },
    messages: {
      bidi: "Bidirectional control character {{character}} reorders how this line displays, so reviewers can read different logic from what runs (Trojan Source). Remove it, or write it as an escape sequence.",
      invisible:
        "Invisible character {{character}} makes different identifiers or strings look identical. Remove it, or write it as an escape sequence if it is intentional.",
      tag: "Unicode tag character {{character}} hides text that people cannot see but tools and models read. Remove it."
    }
  },
  create(context) {
    return {
      Program() {
        const text = context.sourceCode.text
        for (const match of pipe(text, String.matchAll(candidates))) {
          const character = match[0]
          const codePoint = Option.getOrElse(pipe(character, String.codePointAt(0)), () => 0)
          const index = match.index ?? 0
          const after = index + character.length
          const isLeadingBom = codePoint === byteOrderMark && index === 0
          const isEmojiJoin =
            (codePoint === zeroWidthJoiner || codePoint === zeroWidthNonJoiner) &&
            isJoinable(neighbor(pipe(text, String.slice(0, index)), characterBefore)) &&
            isJoinable(neighbor(pipe(text, String.slice(after)), characterAfter))
          if (!isLeadingBom && !isEmojiJoin) {
            context.report({
              loc: { start: context.sourceCode.getLocFromIndex(index), end: context.sourceCode.getLocFromIndex(after) },
              messageId: kindOf(codePoint),
              data: { character: hex(codePoint) }
            })
          }
        }
      }
    }
  }
})
