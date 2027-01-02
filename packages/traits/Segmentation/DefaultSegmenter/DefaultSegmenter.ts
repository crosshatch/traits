import * as Layer from "effect/Layer"
import * as Stream from "effect/Stream"
import * as String from "effect/String"

import { Segmenter } from "../Segmenter.ts"
import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import { css } from "./css.ts"
import { html } from "./html.ts"
import { ini } from "./ini.ts"
import { markdown } from "./markdown.ts"
import { patch } from "./patch.ts"
import { typescript } from "./typescript.ts"
import { yaml } from "./yaml.ts"

/** Cuts each kind of file at the boundaries of its own units, then joins the units up to the token budget. */
export const layer = Layer.succeed(Segmenter, {
  cacheVersion: 1,
  segment: (input) =>
    Stream.suspend(() => {
      const path = String.toLowerCase(input.path)
      if (/\.(?:png|sqlite)$/u.test(path) || String.includes(input.content, "\0")) {
        return Stream.empty
      }
      if (/\.[cm]?tsx?$/u.test(path)) {
        return typescript(input)
      }
      // JSON parses as YAML, so one parser finds the entries of both.
      if (/\.(?:json|ya?ml)$/u.test(path)) {
        return yaml(input)
      }
      if (String.endsWith(path, ".md")) {
        return markdown(input)
      }
      if (String.endsWith(path, ".css")) {
        return css(input)
      }
      if (/\.(?:html|svg)$/u.test(path)) {
        return html(input)
      }
      if (/\.(?:editorconfig|gitmodules|ini|toml)$/u.test(path)) {
        return ini(input)
      }
      if (String.endsWith(path, ".patch")) {
        return patch(input)
      }
      return SegmentStream.fromInput(input)
    }).pipe(SegmentStream.pack)
})
