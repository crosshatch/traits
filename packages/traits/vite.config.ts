import { defineConfig } from "vite-plus"

// Bundle the published CLI separately so TypeScript consumers keep the existing module layout.
export default defineConfig({
  envDir: false,
  publicDir: false,
  ssr: {
    noExternal: true,
    external: ["gpt-tokenizer", "oxc-parser"]
  },
  build: {
    ssr: "Cli/main.ts",
    target: "node26",
    outDir: "dist/bin",
    emptyOutDir: true,
    license: { fileName: "licenses.md" },
    rolldownOptions: {
      // drizzle-kit can load a driver for every database it supports, none of which Traits uses or installs.
      external: (id, importer) =>
        importer !== undefined &&
        /[\\/]drizzle-kit[\\/]/u.test(importer) &&
        !/^(?:[./\\]|[A-Za-z]:|node:|drizzle-orm(?:$|\/(?:_relations|casing|[a-z]+-core)$))/u.test(id),
      output: { entryFileNames: "traits.js" }
    }
  }
})
