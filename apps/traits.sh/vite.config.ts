/* oxlint-disable effecttsgo/async-function -- Vite calls these plugin hooks as async functions. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Vite plugins run outside Effect.
import { readFile } from "node:fs/promises"

import { pipe, String } from "effect"
import { createServer, defineConfig, type Plugin, type ViteDevServer } from "vite-plus"

import type * as Prerender from "./src/prerender.tsx"

const setupGuide = new URL("../../packages/traits/docs/SETUP.md", import.meta.url)

const prerenderPlugin = (): Plugin => {
  let renderer: Promise<ViteDevServer> | undefined
  return {
    name: "traits.sh:prerender",
    configureServer(server) {
      server.watcher.on("change", () => {
        void renderer?.then((rendering) => rendering.environments.ssr.moduleGraph.invalidateAll())
      })
    },
    async transformIndexHtml(html) {
      renderer ??= createServer({
        root: import.meta.dirname,
        configFile: false,
        appType: "custom",
        logLevel: "error",
        server: { middlewareMode: true, ws: false, watch: null }
      })
      const server = await renderer
      const { prerender } = (await server.ssrLoadModule("/src/prerender.tsx")) as typeof Prerender
      const placeholder = '<div id="root"></div>'
      if (!pipe(html, String.includes(placeholder))) {
        return html
      }
      // Escape replacement-string tokens so rendered dollar sequences stay literal.
      const replacement = pipe(`<div id="root">${prerender()}</div>`, String.replaceAll("$", "$$$$"))
      return pipe(html, String.replace(placeholder, replacement))
    },
    async closeBundle() {
      const closing = renderer
      renderer = undefined
      await closing?.then((server) => server.close())
    }
  }
}

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    {
      name: "traits.sh:setup-guide",
      configureServer(server) {
        server.middlewares.use("/SETUP.md", (_request, response) => {
          void readFile(setupGuide, "utf8")
            .then((source) => {
              response.setHeader("Content-Type", "text/plain; charset=utf-8")
              return response.end(source)
            })
            .catch(() => {
              response.statusCode = 500
              return response.end()
            })
        })
      },
      async generateBundle() {
        this.emitFile({ type: "asset", fileName: "SETUP.md", source: await readFile(setupGuide, "utf8") })
      }
    },
    prerenderPlugin()
  ]
})
