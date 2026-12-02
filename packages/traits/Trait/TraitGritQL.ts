import { Array, Option, pipe, Schema as S, String } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

/** A GritQL pattern whose every match is a violation of the trait, found by the GritQL engine rather than judged by a model. Its first line may name the language it is written for, such as language python; JavaScript and TypeScript when it names none. A rewrite in it, such as => `...`, is reported as the suggested fix. */
export type TraitGritQL = typeof TraitGritQL.Type
export const TraitGritQL = S.String.check(isNonBlankPattern, S.isMaxLength(20_000))
  .pipe(S.brand("traits/TraitGritQL"))
  .annotate({
    description:
      "A GritQL pattern whose every match is a violation of the trait, found by the GritQL engine rather than judged by a model. Its first line may name the language it is written for, such as language python; JavaScript and TypeScript when it names none. A rewrite in it, such as => `...`, is reported as the suggested fix."
  })

/** The file extensions of the languages a pattern can name, other than JavaScript and TypeScript, which it is for when it names none. A file with another extension is not checked by the pattern, since the engine would read it as the wrong language. */
const extensionsOf: Readonly<Record<string, ReadonlyArray<string>>> = {
  js: [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"],
  python: [".py", ".pyi"],
  css: [".css"],
  json: [".json"],
  markdown: [".md"],
  yaml: [".yaml", ".yml"],
  sql: [".sql"],
  html: [".html"],
  go: [".go"],
  rust: [".rs"],
  java: [".java"],
  ruby: [".rb"]
}

/** Whether the engine reads the file at this path as the language the pattern is written for. */
export const readsFile = (pattern: TraitGritQL) => {
  const language = pipe(
    pattern,
    String.trimStart,
    String.match(/^language\s+([a-z]+)/u),
    Option.flatMapNullishOr(([, named]) => named),
    Option.getOrElse(() => "js")
  )
  const extensions = extensionsOf[language]
  return (path: string) =>
    extensions === undefined || Array.some(extensions, (extension) => pipe(path, String.endsWith(extension)))
}

/** An example of code in a trait's body that its GritQL check must match, or must not. */
export interface TraitGritQLExample {
  readonly violation: boolean
  /** The extension of a file that holds such code, such as ts or py. */
  readonly extension: string
  readonly code: string
}

const extensionOf: Readonly<Record<string, string>> = { typescript: "ts", javascript: "js", python: "py" }

/** The examples in a trait's body: each fenced code block whose info string names a language and then violation or compliant, such as ```tsx violation. */
export const examplesOf = (body: string): ReadonlyArray<TraitGritQLExample> =>
  pipe(
    Array.fromIterable(
      String.matchAll(/^(`{3,})[ \t]*([\w+-]+)[ \t]+(violation|compliant)[ \t]*\r?\n([\s\S]*?)^\1[ \t]*$/gmu)(body)
    ),
    Array.flatMap(([, , language, kind, code]) =>
      language === undefined || kind === undefined || code === undefined
        ? []
        : [{ violation: kind === "violation", extension: extensionOf[language] ?? language, code }]
    )
  )
