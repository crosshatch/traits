import { Array, Option, pipe, Record, String } from "effect"

import type { TraitCodePattern } from "../Trait/TraitPattern.ts"

/** The file extensions GritQL reads as each of its languages. */
export const extensions: Readonly<Record<string, ReadonlyArray<string>>> = {
  js: ["js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts"],
  python: ["py", "pyi"],
  css: ["css"],
  json: ["json"],
  markdown: ["md", "mdx"],
  yaml: ["yml", "yaml"],
  sql: ["sql"],
  html: ["html"],
  go: ["go"],
  rust: ["rs"],
  ruby: ["rb"],
  java: ["java"],
  kotlin: ["kt", "kts"],
  csharp: ["cs"],
  php: ["php"],
  hcl: ["tf", "hcl"],
  toml: ["toml"],
  vue: ["vue"],
  solidity: ["sol"],
  elixir: ["ex", "exs"]
}

/** The language a pattern is written for, named on its first line as in language python, and JavaScript and TypeScript when none is; with the pattern that follows that line. */
export const partsOf = (pattern: TraitCodePattern) => {
  const named = /^\s*language\s+([a-z]+)[^\n]*(?:\n|$)/u.exec(pattern)
  return named === null
    ? { language: "js", body: pattern }
    : { language: named[1] ?? "js", body: pipe(pattern, String.slice(named[0].length)) }
}

/** The language of a file, by its extension; none when GritQL reads no language from it. */
export const languageOf = (file: string) => {
  const extension = pipe(file, String.split("/"), Array.lastNonEmpty, String.split("."), Array.lastNonEmpty)
  return Array.findFirst(Record.toEntries(extensions), ([, known]) => Array.contains(known, extension)).pipe(
    Option.map(([language]) => language)
  )
}

/** The words a pattern needs in a file to match there: every one of the lists must have a word in the file. No lists means the pattern needs no word, so it can match in any file. */
export type Needed = ReadonlyArray<ReadonlyArray<string>>

const anything: Needed = []

const none: ReadonlyArray<string> = []

/** Both of what two parts of a pattern need, when both must match. */
const both = (needs: ReadonlyArray<Needed>): Needed => Array.flatten(needs)

/** What one of the parts needs, when any one of them is enough: a word of one list of each part, the list with the fewest words; nothing when one part needs nothing. */
const either = (needs: ReadonlyArray<Needed>): Needed =>
  Array.isReadonlyArrayEmpty(needs) || Array.some(needs, Array.isReadonlyArrayEmpty)
    ? anything
    : [
        pipe(
          needs,
          Array.flatMap((need) =>
            Array.reduce(need, none, (fewest, words) =>
              Array.isReadonlyArrayEmpty(fewest) || words.length < fewest.length ? words : fewest
            )
          ),
          Array.dedupe
        )
      ]

// Words so common in code that needing them rules out almost nothing.
const keywords = new Set(
  String.split(
    "const let var function return import from export class def async await if else elif for while do in not and or none null undefined true false self this new lambda",
    " "
  )
)

/** A word of code: letters, digits and underscores, starting with a letter or an underscore. Words are compared lowercased, since some languages grit reads ignore case. */
const wordPattern = /[a-z_][a-z0-9_]*/gu

/** The words of a text, lowercased. */
export const wordsOf = (text: string): ReadonlySet<string> =>
  new Set(
    pipe(
      text,
      String.toLowerCase,
      String.match(wordPattern),
      Option.getOrElse((): ReadonlyArray<string> => [])
    )
  )

/** What a code snippet needs: its longest word that is not a keyword and not part of a metavariable, which code it matches must hold too; nothing when it has none. A word joined to a metavariable, as in foo$bar, is not one, since the code the metavariable stands for continues the word. */
const snippetNeeds = (snippet: string): Needed => {
  const words = pipe(
    snippet,
    String.matchAll(/(?<![\w$])[A-Za-z_]\w*(?![\w$])/gu),
    Array.fromIterable,
    Array.map(([word]) => String.toLowerCase(word)),
    Array.filter((word) => !keywords.has(word))
  )
  return Array.match(words, {
    onEmpty: () => anything,
    onNonEmpty: (all) => [[Array.reduce(all, "", (longest, word) => (word.length > longest.length ? word : longest))]]
  })
}

type Token =
  | { readonly kind: "snippet" | "variable" | "name" | "symbol"; readonly text: string }
  | { readonly kind: "regex" | "string" | "number" }

/** One token of GritQL, by its kind, at the offset the pattern is set to: space and comments, which are passed over; a regular expression; a code snippet; a string; a metavariable; a name, which is not joined to a quote, as a raw snippet is; a number; or a symbol. */
const tokenPattern =
  /(?<space>\s+|\/\/[^\n]*)|(?<regex>r(?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`))|(?<snippet>`(?:[^`\\]|\\.)*`)|(?<string>"(?:[^"\\]|\\.)*")|(?<variable>\$(?:[A-Za-z_]\w*|\.\.\.))|(?<name>[A-Za-z_]\w*(?![\w`"]))|(?<number>\d+(?:\.\d+)?)|(?<symbol><:|=>|[{}(),=!])/suy

/** The tokens of a GritQL pattern, or none when it holds something not known here. */
const tokensOf = (body: string): Option.Option<ReadonlyArray<Token>> => {
  const tokens: Array<Token> = []
  const next = new RegExp(tokenPattern)
  while (next.lastIndex < body.length) {
    const groups = next.exec(body)?.groups
    if (groups === undefined) {
      return Option.none()
    }
    const { name, number, regex, snippet, string, symbol, variable } = groups
    if (snippet !== undefined) {
      tokens.push({ kind: "snippet", text: pipe(snippet, String.slice(1, -1)) })
    } else if (variable !== undefined) {
      tokens.push({ kind: "variable", text: variable })
    } else if (name !== undefined) {
      tokens.push({ kind: "name", text: name })
    } else if (symbol !== undefined) {
      tokens.push({ kind: "symbol", text: symbol })
    } else if (regex !== undefined) {
      tokens.push({ kind: "regex" })
    } else if (string !== undefined) {
      tokens.push({ kind: "string" })
    } else if (number !== undefined) {
      tokens.push({ kind: "number" })
    }
  }
  return Option.some(tokens)
}

// Variables that hold the file's name rather than code in it.
const notCode = new Set(["$filename", "$absolute_filename", "$new_files"])

/** What a GritQL pattern needs, read from its tokens; none for anything not known here, which then needs nothing. What a pattern needs is what any code it matches holds: a snippet needs its longest word, every part of a pattern that must match needs what that part does, and one of a list of which any is enough needs one of what each does. A part that can match without code, such as a negation, a regular expression or a bare metavariable, needs nothing. */
const read = (tokens: ReadonlyArray<Token>): Option.Option<Needed> => {
  let at = 0
  const peek = (offset = 0) => tokens[at + offset]
  const isName = (text: string, offset = 0) => {
    const token = peek(offset)
    return token !== undefined && token.kind === "name" && token.text === text
  }
  const isSymbol = (text: string) => {
    const token = peek()
    return token !== undefined && token.kind === "symbol" && token.text === text
  }
  const expectSymbol = (text: string) => {
    if (!isSymbol(text)) {
      return false
    }
    at += 1
    return true
  }
  /** The items of a list in braces, each read by the given reader, with commas between them and maybe after the last. */
  const list = (item: () => Option.Option<Needed>): Option.Option<ReadonlyArray<Needed>> => {
    if (!expectSymbol("{")) {
      return Option.none()
    }
    const items: Array<Needed> = []
    while (!isSymbol("}")) {
      const read = item()
      if (Option.isNone(read)) {
        return Option.none()
      }
      items.push(read.value)
      if (!expectSymbol(",") && !isSymbol("}")) {
        return Option.none()
      }
    }
    at += 1
    return Option.some(items)
  }
  const condition = (): Option.Option<Needed> => {
    const token = peek()
    if (token === undefined) {
      return Option.none()
    }
    if (token.kind === "symbol" && token.text === "!") {
      at += 1
      return Option.as(condition(), anything)
    }
    if (token.kind === "name") {
      at += 1
      switch (token.text) {
        case "not":
          return Option.as(condition(), anything)
        case "or":
        case "any":
          return Option.map(list(condition), either)
        case "and":
          return Option.map(list(condition), both)
        default:
          return Option.none()
      }
    }
    if (token.kind === "variable") {
      at += 1
      if (expectSymbol("<:")) {
        return Option.map(pattern(), (needed) => (notCode.has(token.text) ? anything : needed))
      }
      // An assignment makes a value rather than finding code.
      return expectSymbol("=") ? Option.as(pattern(), anything) : Option.none()
    }
    return Option.none()
  }
  const primary = (): Option.Option<Needed> => {
    const token = peek()
    if (token === undefined) {
      return Option.none()
    }
    at += 1
    switch (token.kind) {
      case "snippet":
        return Option.some(snippetNeeds(token.text))
      case "string":
      case "regex":
      case "variable":
        return Option.some(anything)
      case "number":
        return Option.none()
      case "symbol":
        return token.text === "!" ? Option.as(pattern(), anything) : Option.none()
      case "name":
        switch (token.text) {
          case "or":
          case "any":
            return Option.map(list(pattern), either)
          case "and":
            return Option.map(list(pattern), both)
          case "not":
          case "maybe":
          case "includes":
          case "every":
            return Option.as(pattern(), anything)
          case "within":
          case "after":
          case "before":
          case "some":
            return pattern()
          case "contains": {
            const contained = pattern()
            if (isName("until")) {
              at += 1
              return Option.flatMap(pattern(), () => contained)
            }
            return contained
          }
          case "bubble":
            if (isSymbol("(")) {
              while (peek()?.kind === "variable" || isSymbol(",")) {
                at += 1
              }
              if (!expectSymbol(")")) {
                return Option.none()
              }
            }
            return pattern()
          default:
            return node()
        }
    }
  }
  /** A syntax node with the patterns its fields match, such as call_expression(function=`fetch`), which needs what each of them does. */
  const node = (): Option.Option<Needed> => {
    if (!expectSymbol("(")) {
      return Option.none()
    }
    const fields: Array<Needed> = []
    while (!isSymbol(")")) {
      if (peek()?.kind !== "name" || peek(1)?.kind !== "symbol") {
        return Option.none()
      }
      at += 1
      if (!expectSymbol("=")) {
        return Option.none()
      }
      const field = pattern()
      if (Option.isNone(field)) {
        return Option.none()
      }
      fields.push(field.value)
      if (!expectSymbol(",") && !isSymbol(")")) {
        return Option.none()
      }
    }
    at += 1
    return Option.some(both(fields))
  }
  const pattern = (): Option.Option<Needed> => {
    let needed = primary()
    while (Option.isSome(needed)) {
      if (isName("as") && peek(1)?.kind === "variable") {
        at += 2
      } else if (isName("where")) {
        at += 1
        const before = needed.value
        needed = Option.map(list(condition), (all) => both([before, ...all]))
      } else {
        return needed
      }
    }
    return needed
  }
  const whole = pattern()
  return at === tokens.length ? whole : Option.none()
}

/** The words a pattern needs in a file to match there, worked out from its GritQL without running it: what code it can match must hold. It may need fewer words than the code it matches holds, never more, so a file that lacks them cannot match it, while one that holds them may still not. A pattern written in a way not known here needs nothing. */
export const neededBy = (pattern: TraitCodePattern): Needed =>
  pipe(
    partsOf(pattern).body,
    tokensOf,
    Option.flatMap(read),
    Option.getOrElse(() => anything)
  )

/** Whether a file whose words these are holds what a pattern needs. */
const holds = (words: ReadonlySet<string>, needed: Needed) =>
  Array.every(needed, (any) => Array.some(any, (word) => words.has(word)))

/** What tells, without an engine, the patterns that cannot match in a file: one written for another language than the file's, every one when the file is in no language GritQL reads, and one whose words the text lacks. A pattern for a language GritQL does not know is never among them. What each pattern needs is worked out once, for every file it is then told for. */
export const screen = (patterns: ReadonlyArray<TraitCodePattern>) => {
  const known = pipe(
    patterns,
    Array.map((pattern) => ({ pattern, language: partsOf(pattern).language, needed: neededBy(pattern) })),
    Array.filter(({ language }) => Record.has(extensions, language))
  )
  return (file: string, text: string): ReadonlySet<TraitCodePattern> => {
    const language = languageOf(file)
    if (Option.isNone(language)) {
      return new Set(Array.map(known, ({ pattern }) => pattern))
    }
    const words = Array.some(known, (one) => one.language === language.value) ? wordsOf(text) : new Set<string>()
    return new Set(
      pipe(
        known,
        Array.filter((one) => one.language !== language.value || !holds(words, one.needed)),
        Array.map(({ pattern }) => pattern)
      )
    )
  }
}
