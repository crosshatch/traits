import * as Array from "effect/Array"
import * as String from "effect/String"
import { isCollection, isPair, LineCounter, Composer, Parser, type YAMLMap, type YAMLSeq } from "yaml"

import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const yaml: SegmentStreamFactory = (input) =>
  SegmentStream.fromBoundaries(input, function* (fits) {
    const { content } = input
    const lines = new LineCounter()
    function* visit(collection: YAMLMap.Parsed | YAMLSeq.Parsed): Generator<number> {
      // Keep opening delimiters and parent keys with the first entry.
      for (const [index, item] of collection.items.entries()) {
        const key = isPair(item) ? item.key : item
        if (index > 0) {
          const offset = key.range[0]
          const start = lines.lineStarts[lines.linePos(offset).line - 1] ?? offset
          yield /^\s*(?:-\s+)?$/u.test(String.slice(content, start, offset)) ? start : offset
        }
        const value = isPair(item) ? item.value : item
        if (isCollection(value)) {
          const [start, end] = value.range
          if (!fits(String.slice(content, start, end))) {
            yield* visit(value)
          }
        }
      }
    }
    const tokens = new Parser(lines.addNewLine).parse(content)
    for (const document of new Composer({ uniqueKeys: false }).compose(tokens)) {
      yield document.range[0]
      // Leave malformed documents intact for the token window fallback.
      if (Array.isReadonlyArrayEmpty(document.errors) && isCollection(document.contents)) {
        yield* visit(document.contents)
      }
    }
  })
