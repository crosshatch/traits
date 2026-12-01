import { Array, Effect, Option, pipe, String } from "effect"
import type { Digest } from "effect/crypto"

import type { InputRange } from "../Input/InputRange.ts"
import type { StructureTag } from "../Trait/TraitConcerns.ts"
import { hash } from "../util/hash.ts"

/**
 * Finds facts about a file and its segments from their path and text alone, so that a trait whose concerns a segment has none of is not asked about it. Prototype for discussion: the facts are found by matching text, which is quick and needs no parser for each language, and can be wrong where code is written in an unusual way.
 */

/** What is known of a language: the facts every file in it has, the modules a file imports, the facts that importing a module gives, and the kinds of code a segment holds. A language is added by adding one of these. */
interface Language {
  /** The file name extensions, without the dot. */
  readonly extensions: ReadonlyArray<string>
  /** The facts of every file in the language. */
  readonly facts: ReadonlyArray<StructureTag>
  /** The modules a file's text imports, as written. */
  readonly imports?: (text: string) => ReadonlyArray<string>
  /** The facts of a file that imports a module, by the module's name; a name that ends with / stands for every module under it. */
  readonly libraries?: ReadonlyArray<readonly [string, ReadonlyArray<StructureTag>]>
  /** The kinds of code a segment can hold, each with what tells it holds one. */
  readonly kinds?: ReadonlyArray<readonly [StructureTag, (segment: string) => boolean]>
}

/** The first group of each match of a pattern in the text. */
const matching = (pattern: RegExp) => (text: string) =>
  Array.flatMap(Array.fromIterable(String.matchAll(pattern)(text)), ([, group]) => (group === undefined ? [] : [group]))

const tests = (pattern: RegExp) => (text: string) => pattern.test(text)

/** Removes comments from JavaScript or TypeScript, roughly: what looks like a comment inside a string is removed too, which only matters to the kinds of code found. */
const withoutComments = (text: string) =>
  pipe(text, String.replaceAll(/\/\*[\s\S]*?\*\//gu, ""), String.replaceAll(/(^|[^:"'`])\/\/[^\n]*/gu, "$1"))

const scriptImports = (text: string) => [
  ...matching(/^\s*(?:import|export)\b[^;'"`]*?\bfrom\s*["']([^"']+)["']/gmu)(text),
  ...matching(/^\s*import\s*["']([^"']+)["']/gmu)(text),
  ...matching(/\b(?:require|import)\s*\(\s*["']([^"']+)["']\s*\)/gu)(text)
]

const scriptLibraries: ReadonlyArray<readonly [string, ReadonlyArray<StructureTag>]> = [
  ["react", ["react"]],
  ["react-dom", ["react"]],
  ["react-native", ["react", "react-native"]],
  ["expo", ["react", "react-native"]],
  ["expo-", ["react", "react-native"]],
  ["next", ["next", "react"]],
  ["zod", ["zod"]],
  ["effect", ["effect"]],
  ["@effect/", ["effect"]],
  ["vitest", ["vitest", "test"]],
  ["@effect/vitest", ["vitest", "test"]],
  ["jest", ["jest", "test"]],
  ["@jest/", ["jest", "test"]],
  ["@testing-library/", ["test"]],
  ["@playwright/test", ["test"]]
]

/** A run of imports and re-exports that are written whole, and nothing else. */
const onlyImports = (segment: string) => {
  const left = pipe(
    withoutComments(segment),
    String.replaceAll(/^\s*import\b[^;'"`]*?["'][^"']+["'][^;\n]*;?/gmu, ""),
    String.replaceAll(
      /^\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*["'][^"']+["'][^;\n]*;?/gmu,
      ""
    )
  )
  return String.trim(left) === "" && String.trim(segment) !== ""
}

const scriptKinds: ReadonlyArray<readonly [StructureTag, (segment: string) => boolean]> = [
  [
    "react-component",
    (segment) =>
      /\b(?:function\s+[A-Z]\w*\s*[(<]|(?:const|let)\s+[A-Z]\w*\b[^=\n]*=|class\s+[A-Z]\w*\s+extends\s+(?:React\.)?(?:Pure)?Component\b)/u.test(
        segment
      ) && /<\/|\/>|<>/u.test(segment)
  ],
  ["react-hook", tests(/\b(?:function\s+use[A-Z]\w*|(?:const|let)\s+use[A-Z]\w*\s*[=:])/u)],
  [
    "route-handler",
    tests(
      /\bexport\s+(?:async\s+)?(?:function|const)\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|loader|action)\b|\b(?:app|router|server)\.(?:get|post|put|patch|delete|all|route)\s*\(/u
    )
  ],
  ["orm-model", tests(/\b(?:pgTable|mysqlTable|sqliteTable|defineTable)\s*\(|@Entity\s*\(/u)],
  [
    "schema",
    tests(
      /\bz\.(?:object|union|discriminatedUnion|enum|array)\s*\(|\b(?:S|Schema)\.(?:Struct|Class|TaggedClass|TaggedError|Union|Literals)\b/u
    )
  ],
  [
    "type-definitions",
    (segment) =>
      /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type\s+\w|enum|const\s+enum)\b/u.test(withoutComments(segment))
  ],
  ["imports", onlyImports]
]

const pythonImports = (text: string) => [
  ...matching(/^[ \t]*from[ \t]+([\w.]+)[ \t]+import\b/gmu)(text),
  ...Array.flatMap(matching(/^[ \t]*import[ \t]+([\w.]+(?:[ \t]*,[ \t]*[\w.]+)*)/gmu)(text), (names) =>
    Array.map(String.split(names, ","), String.trim)
  )
]

const pythonLibraries: ReadonlyArray<readonly [string, ReadonlyArray<StructureTag>]> = [
  ["fastapi", ["fastapi"]],
  ["starlette", ["fastapi"]],
  ["sqlalchemy", ["sqlalchemy"]],
  ["sqlmodel", ["sqlalchemy", "pydantic"]],
  ["pydantic", ["pydantic"]],
  ["pydantic_settings", ["pydantic"]],
  ["alembic", ["alembic", "migration"]],
  ["pytest", ["pytest", "test"]],
  ["unittest", ["test"]]
]

const pythonKinds: ReadonlyArray<readonly [StructureTag, (segment: string) => boolean]> = [
  [
    "route-handler",
    tests(/^[ \t]*@\w+(?:\.\w+)*\.(?:get|post|put|patch|delete|api_route|websocket|route)\s*\(|\bAPIRouter\s*\(/mu)
  ],
  [
    "orm-model",
    tests(
      /\b__tablename__\b|\bMapped\[|\bmapped_column\s*\(|\bColumn\s*\(|^[ \t]*class\s+\w+\((?:[\w.]*\.)?(?:Base|DeclarativeBase|SQLModel)\b/mu
    )
  ],
  ["schema", tests(/^[ \t]*class\s+\w+\([^)]*\b(?:BaseModel|TypedDict|BaseSettings|Schema)\b/mu)],
  ["script", tests(/^if\s+__name__\s*==\s*["']__main__["']|\bargparse\b/mu)]
]

/** The languages facts are found for, by file name extension. A file in none of them has only the facts its path gives. */
const languages: ReadonlyArray<Language> = [
  {
    extensions: ["ts", "mts", "cts"],
    facts: ["code", "typescript"],
    imports: scriptImports,
    libraries: scriptLibraries,
    kinds: scriptKinds
  },
  // JSX is written for React far more often than anything else.
  {
    extensions: ["tsx"],
    facts: ["code", "typescript", "react"],
    imports: scriptImports,
    libraries: scriptLibraries,
    kinds: scriptKinds
  },
  {
    extensions: ["js", "mjs", "cjs"],
    facts: ["code", "javascript"],
    imports: scriptImports,
    libraries: scriptLibraries,
    kinds: scriptKinds
  },
  {
    extensions: ["jsx"],
    facts: ["code", "javascript", "react"],
    imports: scriptImports,
    libraries: scriptLibraries,
    kinds: scriptKinds
  },
  {
    extensions: ["py", "pyi"],
    facts: ["code", "python"],
    imports: pythonImports,
    libraries: pythonLibraries,
    kinds: pythonKinds
  },
  { extensions: ["md", "mdx", "rst", "txt"], facts: ["markdown", "docs"] },
  { extensions: ["sh", "bash", "zsh"], facts: ["code", "shell", "script"] },
  { extensions: ["sql"], facts: ["code", "sql"] },
  { extensions: ["json", "jsonc"], facts: ["json", "config"] },
  { extensions: ["yml", "yaml"], facts: ["yaml", "config"] },
  { extensions: ["toml", "ini", "cfg", "env"], facts: ["config"] },
  { extensions: ["css", "scss", "sass", "less"], facts: ["styles"] },
  { extensions: ["html", "htm", "j2", "jinja", "jinja2", "hbs", "njk"], facts: ["template"] }
]

/** The facts a file's path gives, whatever its language. */
const pathKinds: ReadonlyArray<readonly [StructureTag, RegExp]> = [
  [
    "test",
    /(?:^|\/)(?:tests?|__tests__|__mocks__|e2e|spec|fixtures)\/|\.(?:test|spec|e2e)\.\w+$|(?:^|\/)(?:test_[^/]*|[^/]*_test|conftest)\.py$/u
  ],
  ["migration", /(?:^|\/)(?:migrations?|alembic)\//iu],
  [
    "config",
    /(?:^|\/)(?:[^/]*\.config\.\w+|\.env[^/]*|Dockerfile[^/]*|Makefile|pyproject\.toml|setup\.cfg|tsconfig[^/]*\.json|package\.json|\.[\w-]+rc(?:\.\w+)?)$/u
  ],
  ["script", /(?:^|\/)(?:scripts?|bin)\//u]
]

/** The extension of a file's name, in lower case, without the dot; none for a name with no extension or one that only starts with a dot. */
const extensionOf = (file: string) =>
  pipe(
    /(?:^|\/)[^/]+\.([^./]+)$/u.exec(file),
    Option.fromNullishOr,
    Option.flatMap(([, extension]) => Option.fromNullishOr(extension)),
    Option.map(String.toLowerCase)
  )

/** Whether a module, as an import names it, is the library or one under it. */
const isFrom = (module: string, library: string, separator: string) =>
  pipe(library, String.endsWith("/")) || pipe(library, String.endsWith("-"))
    ? pipe(module, String.startsWith(library))
    : module === library || pipe(module, String.startsWith(`${library}${separator}`))

/** The facts of a file and of each of its segments. */
export interface Structure {
  /** The facts of the file as a whole: those of its path, its language and what it imports, and the kinds of code anywhere in it. */
  readonly whole: ReadonlySet<StructureTag>
  /** The facts of each segment, in the order of the ranges: those of the file's path, language and imports, and the kinds of code in the segment. */
  readonly segments: ReadonlyArray<ReadonlySet<StructureTag>>
}

/** Finds the facts of a file, by its path relative to the workspace root and its text, and of the segments the ranges select. */
export const describe = (file: {
  /** The file's path, relative to the workspace root. */
  readonly path: string
  readonly text: string
  /** The ranges of the text that are checked on their own, in order. */
  readonly ranges: ReadonlyArray<InputRange>
}): Structure => {
  const { ranges, text } = file
  const extension = extensionOf(file.path)
  const language = pipe(
    extension,
    Option.flatMap((name) => Array.findFirst(languages, (candidate) => candidate.extensions.includes(name))),
    Option.getOrUndefined
  )
  // Python names modules under a package with a dot, and JavaScript with a slash.
  const separator = language?.facts.includes("python") === true ? "." : "/"
  const kindsOf = (segment: string): ReadonlyArray<StructureTag> =>
    Array.flatMap(language?.kinds ?? [], ([tag, holds]) => (holds(segment) ? [tag] : []))
  const imported = language?.imports?.(text) ?? []
  const fileFacts: ReadonlyArray<StructureTag> = [
    "any",
    ...(language?.facts ?? []),
    ...Array.flatMap(pathKinds, ([tag, pattern]) => (pattern.test(file.path) ? [tag] : [])),
    ...Array.flatMap(language?.libraries ?? [], ([library, facts]) =>
      Array.some(imported, (module) => isFrom(module, library, separator)) ? facts : []
    )
  ]
  return {
    whole: new Set([...fileFacts, ...kindsOf(text)]),
    segments: Array.map(
      ranges,
      (range) => new Set([...fileFacts, ...kindsOf(pipe(text, String.slice(range.start, range.end)))])
    )
  }
}

/** Finds the facts of a file and its segments, as describe does, remembering them by a digest of the file's path, text and ranges, so that the same file is not looked through twice in a run, nor in the two walks of an estimate. */
export type Describe = (file: Parameters<typeof describe>[0]) => Effect.Effect<Structure, never, Digest.Digest>

/** Makes a describe that remembers what it found, for as long as it is kept. */
export const remembering = Effect.sync((): Describe => {
  const known = new Map<string, Structure>()
  return Effect.fnUntraced(function* (file) {
    const key = yield* hash({
      path: file.path,
      text: file.text,
      ranges: Array.map(file.ranges, ({ end, start }) => [start, end])
    })
    const found = known.get(key)
    if (found !== undefined) {
      return found
    }
    const structure = describe(file)
    known.set(key, structure)
    return structure
  })
})
