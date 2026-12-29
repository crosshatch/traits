import tailwindcss from "@tailwindcss/vite"
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite"
import { markdown } from "effect/ui/html/MarkdownVite"
import { defineConfig } from "vite-plus"

import { docsHighlight } from "./src/docs/DocsHighlightVite.ts"
import { docsText } from "./src/docs/DocsTextVite.ts"
import { DocFrontmatter, DocIslands } from "./src/docs/Vocabulary.ts"

const origin = "https://traits.sh"
const content = "../../packages/traits/docs"

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    tailwindcss(),
    markdown({
      islands: DocIslands,
      frontmatter: DocFrontmatter
    }),
    docsHighlight({ content }),
    docsText({ content, setup: "../../packages/traits/SETUP.md", origin }),
    htmlServer({ entry: "/src/entry.server.ts", origin })
  ]
})
