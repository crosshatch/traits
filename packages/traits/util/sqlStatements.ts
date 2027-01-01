import * as Array from "effect/Array"
import * as String from "effect/String"

const tokens = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\/|;/gu

const comments = /--[^\n]*|\/\*[\s\S]*?\*\//gu

/** The statements of a SQL script, each without its closing semicolon. A trigger's body stays in its statement. */
export const sqlStatements = (script: string): ReadonlyArray<string> => {
  const statements: Array<string> = []
  let start = 0
  let previous = 0
  for (const match of String.matchAll(script, tokens)) {
    if (match[0] !== ";") {
      continue
    }
    const end = match.index ?? start
    const part = String.trim(String.replaceAll(String.slice(script, previous, end), comments, " "))
    const insideTrigger = previous !== start
    previous = end + 1
    // SQLite terminates a trigger with a standalone END following the last body statement's semicolon.
    // BEGIN and END elsewhere can be identifiers, including unquoted column names.
    if (insideTrigger ? String.toLowerCase(part) !== "end" : /^create\s+(?:temp(?:orary)?\s+)?trigger\b/iu.test(part)) {
      continue
    }
    statements.push(String.slice(script, start, end))
    start = previous
  }
  statements.push(String.slice(script, start))
  return Array.filter(Array.map(statements, String.trim), (statement) =>
    String.isNonEmpty(String.trim(String.replaceAll(statement, comments, "")))
  )
}
