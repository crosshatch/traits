import * as Stream from "effect/Stream"
import * as String from "effect/String"

import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const markdown: SegmentStreamFactory = (input) =>
  Stream.suspend(() => {
    let frontmatter = false
    let fence = ""
    let hasBody = false
    let newParagraph = false
    let heading = false
    return SegmentStream.fromLines(input, (line, index) => {
      if (index === 0 && line === "---") {
        frontmatter = true
      }
      if (frontmatter) {
        if (index > 0 && /^(?:---|\.\.\.)\s*$/u.test(line)) {
          frontmatter = false
        }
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
  })
