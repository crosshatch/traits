import { defineConfig } from "vite-plus"

// Bundle the published CLI separately so TypeScript consumers keep the existing module layout.
export default defineConfig({
  envDir: false,
  publicDir: false,
  ssr: {
    noExternal: true,
    external: ["drizzle-kit", "gpt-tokenizer", "oxc-parser"]
  },
  build: {
    ssr: "Cli/main.ts",
    target: "node26",
    outDir: "dist/bin",
    emptyOutDir: true,
    license: { fileName: "licenses.md" },
    rolldownOptions: { output: { entryFileNames: "traits.js" } }
  }
})
