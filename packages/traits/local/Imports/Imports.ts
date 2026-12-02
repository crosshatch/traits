import { createHash } from "node:crypto"

import { Array, Console, Effect, Option, pipe, String } from "effect"

import type { ImportBinding, ImportScan } from "../../TraitRun/ImportFacts.ts"
import * as TypeScriptSegmentation from "../Segmentation/segmenters/typescript.ts"

/** A module path relative to the workspace root: the directory of the importing file joined with a relative path, with . and .. resolved and a script extension dropped. */
const resolve = (directory: ReadonlyArray<string>, relative: string): string =>
  pipe(
    Array.reduce(String.split(relative, "/"), directory, (parts, part) =>
      part === "." || part === "" ? parts : part === ".." ? Array.dropRight(parts, 1) : Array.append(parts, part)
    ),
    Array.join("/"),
    String.replace(/\.(?:[cm]?[jt]s|[jt]sx)$/u, "")
  )

const directoryOf = (file: string) => Array.dropRight(String.split(file, "/"), 1)

/** Modules that a script loads by require or import(), by a literal name; what the file calls them is not read, so they count as used throughout it. */
const loaded = /\b(?:require|import)\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/gu

/** The imports of a JavaScript or TypeScript file, from the parser: each named, default and namespace import, each module imported only for its effects, and each module loaded by a literal name. */
const scriptImports =
  (parse: TypeScriptSegmentation.Parse) =>
  (file: string, text: string): Option.Option<ReadonlyArray<ImportBinding>> =>
    Option.map(parse(file, text), (parsed) => {
      const moduleOf = (request: string) =>
        String.startsWith(".")(request) ? resolve(directoryOf(file), request) : request
      const declared = Array.flatMap(parsed.module.staticImports, ({ entries, moduleRequest }) => {
        const module = moduleOf(moduleRequest.value)
        return Array.isReadonlyArrayNonEmpty(entries)
          ? Array.map(entries, ({ importName, localName }): ImportBinding => ({
              module,
              imported:
                importName.kind === "NamespaceObject"
                  ? "*"
                  : importName.kind === "Default" || importName.name === null
                    ? "default"
                    : importName.name,
              local: localName.value
            }))
          : [{ module, imported: "*", local: undefined } satisfies ImportBinding]
      })
      const dynamic = Array.flatMap(Array.fromIterable(String.matchAll(loaded)(text)), ([, request]) =>
        request === undefined ? [] : [{ module: moduleOf(request), imported: "*", local: undefined }]
      )
      return [...declared, ...dynamic]
    })

const fromImport = /^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#;]*)/gmu
const plainImport = /^[ \t]*import[ \t]+([^\n#;]+)/gmu
const alias = /^([\w.*]+)(?:\s+as\s+(\w+))?$/u

/** Each name in a Python import list, such as a, b as c or (a, b), with the name it is bound to. */
const aliases = (list: string) =>
  Array.flatMap(pipe(list, String.replace(/[()\\]/gu, " "), String.split(",")), (item) => {
    const found = alias.exec(String.trim(item))
    const name = found?.[1]
    return name === undefined ? [] : [{ name, local: found?.[2] ?? name }]
  })

/** The imports of a Python file, read from its import statements: from x import a as b, import x.y as z, and relative imports, which are made paths relative to the workspace root. A star import counts as used throughout the file. */
const pythonImports = (file: string, text: string): ReadonlyArray<ImportBinding> => {
  const from = Array.flatMap(Array.fromIterable(String.matchAll(fromImport)(text)), ([, dots, path, list]) => {
    // Each group takes part in every match, though it may be empty.
    if (dots === undefined || path === undefined || list === undefined) {
      return []
    }
    const module =
      dots === ""
        ? path
        : resolve(Array.dropRight(directoryOf(file), dots.length - 1), String.replaceAll(".", "/")(path))
    return Array.map(aliases(list), ({ local, name }) =>
      name === "*" ? { module, imported: "*", local: undefined } : { module, imported: name, local }
    )
  })
  const plain = Array.flatMap(Array.fromIterable(String.matchAll(plainImport)(text)), ([, list]) =>
    Array.map(list === undefined ? [] : aliases(list), ({ local, name }) => ({
      module: name,
      imported: "*",
      // import a.b binds a, and a.b.c reaches into it.
      local: local === name ? String.split(name, ".")[0] : local
    }))
  )
  return [...from, ...plain]
}

const scripts = /\.(?:[cm]?[jt]s|[jt]sx)$/u
const python = /\.pyi?$/u

/** Gets ready to read the imports of a project's files for one run, and returns what reads them: JavaScript and TypeScript files with the parser that divides them into segments, and Python files from their import statements. Files in other languages, and scripts that do not parse, have no imports read, so no trait is left out of them. What is read is remembered by the file's path and text, so a file read again as it was is not parsed again. */
export const prepare = Effect.gen(function* () {
  const parse = yield* TypeScriptSegmentation.loadParser.pipe(
    // Without the parser the run still checks every file, only without leaving traits out of scripts by their imports.
    Effect.tapError((error) =>
      Console.error(
        `${error.message} JavaScript and TypeScript files are checked against every trait. Cause: ${globalThis.String(error.cause)}`
      )
    ),
    Effect.option
  )
  const read = (file: string, text: string): Option.Option<ReadonlyArray<ImportBinding>> =>
    scripts.test(file)
      ? Option.flatMap(parse, (script) => scriptImports(script)(file, text))
      : python.test(file)
        ? Option.some(pythonImports(file, text))
        : Option.none()
  const remembered = new Map<string, Option.Option<ReadonlyArray<ImportBinding>>>()
  const scan: ImportScan = (file, text) => {
    const key = createHash("sha256").update(file).update("\0").update(text).digest("hex")
    const known = remembered.get(key)
    if (known !== undefined) {
      return known
    }
    const found = read(file, text)
    remembered.set(key, found)
    return found
  }
  return scan
})
