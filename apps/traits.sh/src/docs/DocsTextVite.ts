import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as String from "effect/String"
import type { PluginOption } from "vite-plus"

import { SiteRoute } from "../routes.ts"
import { sections } from "./Vocabulary.ts"

// Every docs page as plain Markdown, for agents: `/docs/<slug>.md`, and an
// index of them at `/llms.txt`. Served from content/docs in dev and emitted
// as files in a build. A build also emits `/sitemap.xml`, for search engines.

interface Page {
  readonly slug: string
  readonly rank: readonly [number, number]
  readonly title: string
  readonly description: string
  readonly text: string
}

const fields = (block: string) =>
  Record.fromEntries(
    Array.flatMap(String.split(block, "\n"), (line) =>
      Option.match(pipe(line, S.decodeUnknownOption(S.TemplateLiteralParser([S.String, ":", S.String]))), {
        onNone: () => [],
        onSome: ([name, , value]) => [[String.trim(name), String.trim(value)] as const]
      })
    )
  )

const readingOrder = Order.combine(
  Order.mapInput(Order.Number, (page: Page) => page.rank[0]),
  Order.mapInput(Order.Number, (page: Page) => page.rank[1])
)

const readPages = async (directory: string): Promise<ReadonlyArray<Page>> => {
  const entries = await readdir(directory)
  const names = Array.filter(entries, (name) => String.endsWith(name, ".md"))
  const pages = await Promise.all(
    Array.map(names, async (name) => {
      const source = await readFile(path.join(directory, name), "utf8")
      return pipe(
        source,
        S.decodeUnknownOption(
          S.TemplateLiteralParser([
            "---\n",
            S.String.check(S.isPattern(/^(?![\s\S]*\n---(?:\n|$))/u)),
            "\n---\n",
            S.String
          ])
        ),
        Option.map(([, block, , body]) => {
          const meta = fields(block)
          return {
            slug: String.slice(name, 0, -".md".length),
            title: meta.title ?? name,
            description: meta.description ?? "",
            rank: [(sections as ReadonlyArray<string | undefined>).indexOf(meta.section), Number(meta.order)] as const,
            // Island directives read as plain Markdown: a tab's label becomes a bold
            // line, a callout's title a bold lead, and the rest of the fences go. The
            // specimen only illustrates, so it is dropped.
            text: pipe(
              body,
              String.replace(/^\n+/u, ""),
              String.replace(/^:{3,}Tab\{label="(?<label>[^"]*)"\}\n/gmu, "**$<label>**\n"),
              String.replace(/^:{3,}Callout\{[^}]*?title="(?<title>[^"]*)"[^}]*\}\n/gmu, "**$<title>.** "),
              String.replace(/^:{2,}\w*(?:\{[^}]*\})?\n/gmu, ""),
              String.replace(/\n{3,}/gu, "\n\n")
            )
          }
        })
      )
    })
  )
  // Reading order: by section, then by `order` within it.
  return Array.sort(Array.getSomes(pages), readingOrder)
}

const llms = (origin: string, pages: ReadonlyArray<Page>) =>
  Array.join(
    [
      "# Traits",
      "",
      "> Fix the pattern, not the instance. Traits turns your feedback into traits your agent keeps, checks every change against, and sharpens as it goes.",
      "",
      "## Setup",
      "",
      `- [SETUP.md](${origin}/SETUP.md): Instructions for an agent to set up Traits in a project or migrate it from an earlier release.`,
      "",
      "## Docs",
      "",
      ...Array.map(pages, (page) => `- [${page.title}](${origin}/docs/${page.slug}.md): ${page.description}`),
      ""
    ],
    "\n"
  )

const sitemap = (origin: string, pages: ReadonlyArray<Page>) =>
  Array.join(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...Array.map(
        [
          SiteRoute.Landing.href(),
          SiteRoute.DocsIndex.href(),
          ...Array.map(pages, (page) => SiteRoute.Doc.href({ params: { slug: page.slug } }))
        ],
        (href) => `  <url><loc>${origin}${href}</loc></url>`
      ),
      "</urlset>",
      ""
    ],
    "\n"
  )

export const docsText = (options: {
  readonly content: string
  readonly setup: string
  readonly origin: string
}): PluginOption => {
  let directory = ""
  let setup = ""
  return {
    name: "traits:docs-text",
    configResolved(config) {
      directory = path.resolve(config.root, options.content)
      setup = path.resolve(config.root, options.setup)
    },
    configureServer(server) {
      // oxlint-disable-next-line max-params -- Connect calls middleware with the request, the response and the next handler.
      server.middlewares.use((request, response, next) => {
        const url = request.url === undefined ? "" : Array.headNonEmpty(String.split(request.url, "?"))
        if (url === "/SETUP.md") {
          readFile(setup, "utf8")
            .then((text) => {
              response.setHeader("Content-Type", "text/markdown; charset=utf-8")
              return response.end(text)
            })
            // oxlint-disable-next-line promise/no-callback-in-promise -- Connect takes a failed request's error through `next`.
            .catch(next)
          return undefined
        }
        const slug = pipe(
          url,
          S.decodeUnknownOption(S.TemplateLiteralParser(["/docs/", S.String, ".md"])),
          Option.map(([, name]) => name),
          Option.getOrUndefined
        )
        if (url !== "/llms.txt" && slug === undefined) {
          return next()
        }
        readPages(directory)
          .then((pages) => {
            const text =
              slug === undefined
                ? llms(options.origin, pages)
                : Array.findFirst(pages, (candidate) => candidate.slug === slug).pipe(
                    Option.map((page) => page.text),
                    Option.getOrUndefined
                  )
            if (text === undefined) {
              // oxlint-disable-next-line promise/no-callback-in-promise -- Connect hands a request it does not serve on through `next`, once the pages are read.
              return next()
            }
            response.setHeader("Content-Type", `text/${slug === undefined ? "plain" : "markdown"}; charset=utf-8`)
            return response.end(text)
          })
          // oxlint-disable-next-line promise/no-callback-in-promise -- Connect takes a failed request's error through `next`.
          .catch(next)
      })
    },
    async generateBundle() {
      // Only the client build writes files to serve.
      if (this.environment.name !== "client") {
        return
      }
      const pages = await readPages(directory)
      for (const page of pages) {
        this.emitFile({ type: "asset", fileName: `docs/${page.slug}.md`, source: page.text })
      }
      this.emitFile({ type: "asset", fileName: "llms.txt", source: llms(options.origin, pages) })
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap(options.origin, pages) })
      this.emitFile({ type: "asset", fileName: "SETUP.md", source: await readFile(setup, "utf8") })
    }
  }
}
