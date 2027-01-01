import * as Array from "effect/Array"
import * as String from "effect/String"

const tokens =
  /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\/|;|\b(?:begin|case|end)\b/giu

const comments = /--[^\n]*|\/\*[\s\S]*?\*\//gu

/** The statements of a SQL script, each without its closing semicolon. A trigger's body stays in its statement. */
export const sqlStatements = (script: string): ReadonlyArray<string> => {
  const statements: Array<string> = []
  let start = 0
  let depth = 0
  for (const match of String.matchAll(script, tokens)) {
    const token = String.toLowerCase(match[0])
    if (token === "begin" || token === "case") {
      depth++
    } else if (token === "end") {
      depth--
    } else if (token === ";" && depth === 0) {
      const end = match.index ?? start
      statements.push(String.slice(script, start, end))
      start = end + 1
    }
  }
  statements.push(String.slice(script, start))
  return Array.filter(Array.map(statements, String.trim), (statement) =>
    String.isNonEmpty(String.trim(String.replaceAll(statement, comments, "")))
  )
}
