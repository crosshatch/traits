import { defineConfig } from "vite-plus"

// Bundle the published CLI separately so TypeScript consumers keep the existing module layout.
export default defineConfig({
  envDir: false,
  publicDir: false,
  ssr: {
    noExternal: true,
    external: ["drizzle-kit", "gpt-tokenizer", "oxc-parser"]
  },
  // Fixes the channel in the built CLI, so the environment it later runs in cannot change it.
  // oxlint-disable-next-line effecttsgo/global-json, effecttsgo/process-env -- Vite takes the replacement as source text, and the config runs outside Effect.
  define: { "process.env.TRAITS_CHANNEL": JSON.stringify(process.env.TRAITS_CHANNEL ?? "dev") },
  build: {
    ssr: "Cli/main.ts",
    target: "node26",
    outDir: "dist/bin",
    emptyOutDir: true,
    license: { fileName: "licenses.md" },
    rolldownOptions: { output: { entryFileNames: "traits.js" } }
  }
})
