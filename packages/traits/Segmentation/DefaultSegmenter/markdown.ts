import { Effect, Stream, String } from "effect"

import * as TraitLocation from "../../Trait/TraitLocation.ts"
import { SegmentationPolicy } from "../SegmentationPolicy.ts"
import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"
import { TokenCounter } from "../TokenCounter.ts"

export const markdown: SegmentStreamFactory = Effect.fnUntraced(function* (input) {
  // A metatrait needs the rule and its examples together to assess repetition.
  if (TraitLocation.isFile(input.path)) {
    const policy = yield* SegmentationPolicy
    const counter = yield* TokenCounter
    if (counter.fits(input.content, policy.maxTokens)) return Stream.succeed({ input })
  }
  let frontmatter = false
  let fence = ""
  let hasBody = false
  let newParagraph = false
  let heading = false
  return SegmentStream.fromLines(input, (line, index) => {
    if (index === 0 && line === "---") frontmatter = true
    if (frontmatter) {
      if (index > 0 && /^(?:---|\.\.\.)\s*$/u.test(line)) frontmatter = false
      return false
    }
    const marker = /^ {0,3}(?<marker>`{3,}|~{3,})/u.exec(line)?.groups?.marker
    if (fence !== "") {
      if (marker !== undefined && String.startsWith(marker, fence) && String.trim(line) === marker) {
        fence = ""
        newParagraph = true
      }
      return false
    }
    if (String.trim(line) === "") {
      newParagraph = true
      return false
    }
    const isHeading = /^ {0,3}#{1,6}(?:\s|$)/u.test(line)
    const split =
      hasBody &&
      (isHeading || (!heading && (newParagraph || marker !== undefined || /^ {0,3}(?:[-*+]|\d+\.)\s/u.test(line))))
    fence = marker ?? ""
    hasBody = true
    heading = isHeading
    newParagraph = false
    return split
  })
}, Stream.unwrap)
