import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"
import type * as Markdown from "effect/ui/html/Markdown"
import * as MarkdownParser from "effect/ui/html/MarkdownParser"
import { createCssVariablesTheme, createHighlighter, type BundledLanguage } from "shiki"
import type { PluginOption } from "vite-plus"

// Highlights every fenced block in the docs once, at build time, with Shiki.
// The page imports the result from `virtual:docs/highlight`: a record from
// `language + "\n" + code` to lines of tokens. A token names a Shiki
// variable (`--code-<name>`) rather than a colour, so styles.css picks the
// colours, in both themes, from the design tokens.

const id = "virtual:docs/highlight"
const resolved = `\0${id}`

const theme = createCssVariablesTheme({ name: "traits", variablePrefix: "--code-", fontStyle: true })

// Fence names to Shiki's; a block in no listed language renders plain.
const languages: Record<string, BundledLanguage> = {
  sh: "shellscript",
  shell: "shellscript",
  bash: "shellscript",
  json: "json",
  jsonc: "jsonc",
  markdown: "markdown",
  md: "markdown",
  sql: "sql",
  toml: "toml",
  yaml: "yaml",
  yml: "yaml",
  ts: "typescript",
  typescript: "typescript"
}

interface Block {
  readonly language: string
  readonly code: string
}

const blocksIn = (blocks: ReadonlyArray<Markdown.Block>): ReadonlyArray<Block> =>
  Array.flatMap(blocks, (block): ReadonlyArray<Block> => {
    switch (block._tag) {
      case "CodeBlock":
        return [{ language: Option.getOrElse(block.language, () => ""), code: block.value }]
      case "List":
        return Array.flatMap(block.items, (item) => blocksIn(item.blocks))
      case "Blockquote":
      case "Island":
        return blocksIn(block.blocks)
      case "Heading":
      case "Paragraph":
      case "Table":
      case "ThematicBreak":
        return []
    }
  })

/** A token: its text, the `--code-` variable naming its colour, and 1 when italic. */
export type Token = readonly [text: string, colour: string, italic?: 1]

export const docsHighlight = (options: { readonly content: string }): PluginOption => {
  let root = process.cwd()
  const highlighter = createHighlighter({
    themes: [theme],
    langs: [...new Set(Record.values(languages))]
  })
  return {
    name: "traits:docs-highlight",
    configResolved(config) {
      root = config.root
    },
    resolveId: (source) => (source === id ? resolved : undefined),
    async load(source) {
      if (source !== resolved) {
        return undefined
      }
      const directory = path.resolve(root, options.content)
      const entries = await readdir(directory)
      const files = Array.map(
        Array.filter(entries, (name) => String.endsWith(name, ".md")),
        (name) => path.join(directory, name)
      )
      const sources = await Promise.all(Array.map(files, (file) => readFile(file, "utf8")))
      const shiki = await highlighter
      const table: Record<string, ReadonlyArray<ReadonlyArray<Token>>> = {}
      for (const file of files) {
        this.addWatchFile(file)
      }
      for (const text of sources) {
        const { document } = MarkdownParser.parseMarkdownLenient(text)
        for (const { code, language } of blocksIn(document.blocks)) {
          const lang = languages[language]
          if (lang === undefined) {
            continue
          }
          table[`${language}\n${code}`] = Array.map(shiki.codeToTokensBase(code, { lang, theme }), (line) =>
            Array.map(line, (token): Token => {
              const colour = pipe(
                token.color ?? "",
                S.decodeUnknownOption(S.TemplateLiteralParser(["var(--code-", S.String, ")"])),
                Option.match({ onNone: () => "foreground", onSome: ([, name]) => name })
              )
              return (token.fontStyle ?? 0) % 2 !== 0 ? [token.content, colour, 1] : [token.content, colour]
            })
          )
        }
      }
      // oxlint-disable-next-line effecttsgo/global-json -- Vite takes the virtual module as source text, built here outside Effect.
      return `export default ${JSON.stringify(table)}`
    }
  }
}
