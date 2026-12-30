import tailwindcss from "@tailwindcss/vite"
import * as HtmlServerVite from "effect/ui/html/HtmlServerVite"
import * as MarkdownVite from "effect/ui/html/MarkdownVite"
import { defineConfig } from "vite-plus"

import { docsHighlight } from "./src/docs/DocsHighlightVite.ts"
import { docsText } from "./src/docs/DocsTextVite.ts"
import { DocFrontmatter, DocIslands } from "./src/docs/Vocabulary.ts"
import { origin } from "./src/head.ts"

const content = "../../packages/traits/docs"

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    tailwindcss(),
    MarkdownVite.markdown({
      islands: DocIslands,
      frontmatter: DocFrontmatter
    }),
    docsHighlight({ content }),
    docsText({ content, setup: "../../packages/traits/SETUP.md", origin }),
    HtmlServerVite.plugin({ entry: "/src/entry.server.ts", origin })
  ]
})
