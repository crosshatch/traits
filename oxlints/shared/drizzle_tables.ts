import type { ESTree } from "vite-plus/lint/plugins"

const TABLE_MODULE = /^drizzle-orm\/(?:sqlite|pg|mysql|gel|singlestore)-core$/u
const TABLE_FACTORY = /^(?:sqlite|pg|mysql|gel|singlestore)Table$/u

/** Local names of the Drizzle table constructors a file imports. */
export const tableFactories = (program: ESTree.Program): ReadonlySet<string> => {
  const names = new Set<string>()
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration" || !TABLE_MODULE.test(statement.source.value)) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (
        specifier.type === "ImportSpecifier" &&
        specifier.imported.type === "Identifier" &&
        TABLE_FACTORY.test(specifier.imported.name)
      ) {
        names.add(specifier.local.name)
      }
    }
  }
  return names
}

/** The declaration an export statement exports, or null for any other statement. */
export const exported = (statement: ESTree.Node | undefined) =>
  statement?.type === "ExportNamedDeclaration" ? statement.declaration : null

/** The name a top-level statement binds to a table constructor call, exported or not, or null. */
export const declaredTable = (
  statement: ESTree.Node,
  factories: ReadonlySet<string>
): ESTree.BindingIdentifier | null => {
  const declaration = exported(statement) ?? statement
  if (declaration.type !== "VariableDeclaration") {
    return null
  }
  const [declarator] = declaration.declarations
  const init = declarator?.init
  return declarator?.id.type === "Identifier" &&
    init?.type === "CallExpression" &&
    init.callee.type === "Identifier" &&
    factories.has(init.callee.name)
    ? declarator.id
    : null
}
