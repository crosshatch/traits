import { Array, Effect, Option, Order, pipe, Record, String } from "effect"
import type { Digest } from "effect/crypto"

import type { StorageError } from "../StorageError.ts"
import type { DataConcept, TraitData } from "../Trait/TraitData.ts"
import { hash } from "../util/hash.ts"
import type { Files } from "./TraitRun.ts"

/**
 * Maps the app's data model from its ORM and migration code, and finds which parts of it each segment touches, so that a trait that names parts of the data model is only asked about segments that touch them. Nothing is asked of a model: models, columns and relations are read from SQLAlchemy classes in Python, Prisma schemas and Drizzle tables by matching text, which is quick and needs no parser, and can miss code written in an unusual way. Prototype for discussion.
 */

/** The languages whose code can reach a model: an ORM's models are reached from the language that defines them, and SQL reaches every one. */
type Family = "python" | "script"

/** A column that a model declares or inherits. */
export interface Column {
  readonly name: string
  /** The table or model that its foreign key points at, when it has one. */
  readonly references: string | undefined
  /** Whether its values are one of a fixed set, such as a Python enum. */
  readonly enumerated: boolean
}

/** A class or table that a file defines: a model when it has a table, otherwise a base whose columns the models built on it inherit. */
export interface Definition {
  readonly name: string
  readonly table: string | undefined
  /** The names of the classes it is built on. */
  readonly bases: ReadonlyArray<string>
  readonly columns: ReadonlyArray<Column>
  /** The models it has relationships with, by name. */
  readonly relations: ReadonlyArray<string>
  readonly family: Family
}

/** A model of the app, with the columns it declares and inherits. */
export interface Model extends Definition {
  readonly table: string
}

/** A kind of column that traits often care about, found from its name: a column that says which tenant owns a row, one that marks a row deleted without removing it, or one that holds a row's status. */
type ColumnKind = "tenant" | "soft-delete" | "status"

/** The app's data model, and what finds where segments touch it. */
export interface DataModelMap {
  readonly models: ReadonlyArray<Model>
  /** The columns of each kind. */
  readonly kinds: Readonly<Record<ColumnKind, ReadonlySet<string>>>
  /** Whether any of the files is a migration. */
  readonly migrations: boolean
  /** Finds the names of models and tables in code of each family. */
  readonly names: Readonly<Partial<Record<Family | "sql", RegExp>>>
  /** Finds the names of columns. */
  readonly columns: RegExp | undefined
  /** The names a model goes by, its class and its table, by either one. */
  readonly aliases: ReadonlyMap<string, ReadonlySet<string>>
  readonly columnNames: ReadonlySet<string>
}

/** The parts of the data model a segment touches. */
export interface Touches {
  /** The names of the models and tables it names. */
  readonly names: ReadonlySet<string>
  /** The names of the columns it names. */
  readonly columns: ReadonlySet<string>
  readonly defines: boolean
  readonly migration: boolean
  readonly queries: boolean
  readonly writes: boolean
  /** Whether it names a model or table, defines a model, or is a migration. */
  readonly models: boolean
}

const migrationPath = /(?:^|\/)(?:migrations?|alembic)\//iu
const migrationCall =
  /\bop\.(?:create_table|drop_table|add_column|drop_column|alter_column|create_index|drop_index|execute|create_foreign_key|rename_table)\(/u
const testPath =
  /(?:^|\/)(?:tests?|__tests__|e2e|spec|fixtures)\/|\.(?:test|spec)\.\w+$|(?:^|\/)(?:test_[^/]*|[^/]*_test|conftest)\.py$/u
const queryCall =
  /\b(?:select|exists)\(|\.(?:query|filter|filter_by|where|scalars?|scalar_one|execute|join|order_by|find(?:Many|First|Unique)\w*|count|aggregate|groupBy)\(|\bdb\.query\.|\bsession\.get\(/u
const writeCall =
  /\b(?:insert|update|delete)\(|\.(?:add|add_all|delete|merge|flush|commit|bulk_\w+|create(?:Many)?|update(?:Many)?|upsert|delete(?:Many)?|insert|values|set|returning)\(/u
const tenantName = /^(?:tenant|org|organization|organisation|account|workspace|company|team)_?id$/iu
const softDeleteName =
  /^(?:deleted|is_?deleted|deleted_?at|archived|is_?archived|archived_?at|removed_?at|discarded_?at)$/iu
const statusName = /(?:^|_)(?:status|state)$/iu

/** A file's text, or a part of it, as a file at a path. */
interface Text {
  /** The file's path, relative to the workspace root. */
  readonly path: string
  readonly text: string
}

const lines = String.split("\n")

/** Each match of a pattern that finds every match, such as one with the g flag, with where it starts. */
const matches = (pattern: RegExp) => (text: string) =>
  Array.flatMap(Array.fromIterable(pipe(text, String.matchAll(pattern))), (found) =>
    found.index === undefined ? [] : [Object.assign(found, { index: found.index })]
  )

/** The first group of each match of a pattern that finds every match. */
const firstGroups = (pattern: RegExp) => (text: string) =>
  Array.flatMap(matches(pattern)(text), ([, group]) => (group === undefined ? [] : [group]))

const extensionOf = (path: string) => {
  const extension = /\.([^./]+)$/u.exec(path)?.[1]
  return extension === undefined ? undefined : String.toLowerCase(extension)
}

const scriptExtensions = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "prisma"]

/** The family of code a file holds, by its extension; none for a file that reaches no ORM. */
const familyOf = (path: string): Family | "sql" | undefined => {
  const extension = extensionOf(path)
  if (extension === "sql") {
    return "sql"
  }
  if (extension === "py" || extension === "pyi") {
    return "python"
  }
  return extension !== undefined && Array.contains(scriptExtensions, extension) ? "script" : undefined
}

/** Whether a file, or a segment of one, is a database migration: it is under a migrations folder or makes Alembic schema changes. */
export const isMigration = ({ path, text }: Text) => migrationPath.test(path) || migrationCall.test(text)

const isBlank = (line: string) => String.isEmpty(String.trim(line))
const indentOf = (line: string) => line.length - String.trimStart(line).length

/** The statements directly in a Python class body: each line at the body's indentation, with the lines that continue it. */
const statementsOf = (body: ReadonlyArray<string>): ReadonlyArray<string> => {
  const first = Array.findFirst(body, (line) => !isBlank(line) && !pipe(line, String.trimStart, String.startsWith("#")))
  if (Option.isNone(first)) {
    return []
  }
  const indent = indentOf(first.value)
  const statements: Array<string> = []
  for (const line of body) {
    const top = !isBlank(line) && indentOf(line) === indent
    if (top) {
      // Methods, decorators, nested classes and closing brackets end what came before without starting a statement.
      statements.push(/^(?:#|@|def |async |class |\)|\]|\})/u.test(String.trimStart(line)) ? "" : line)
    } else if (statements.length > 0 && (isBlank(line) || indentOf(line) > indent)) {
      statements.push(`${statements.pop() ?? ""}\n${line}`)
    }
  }
  return Array.filter(statements, String.isNonEmpty)
}

/** The body of the class declared at an offset: the lines after it up to the next one that is not indented. */
const classBody = (text: string, offset: number) => {
  const after = Array.drop(lines(text), lines(pipe(text, String.slice(0, offset))).length)
  return Array.takeWhile(after, (line) => isBlank(line) || /^[\s#)]/u.test(line))
}

/** SQLAlchemy classes: a class with __tablename__ is a model, and any class with columns is a base that models can inherit them from. */
const pythonDefinitions = (text: string): ReadonlyArray<Omit<Definition, "family">> =>
  Array.flatMap(matches(/^class[ \t]+(\w+)[ \t]*(?:\(([^)]*)\))?[ \t]*:/gmu)(text), (declared) => {
    const [, name = "", bases = ""] = declared
    const body = classBody(text, declared.index)
    const table = /^[ \t]+__tablename__[ \t]*(?::[^=\n]*)?=[ \t]*["'](\w+)["']/mu.exec(Array.join(body, "\n"))?.[1]
    const columns: Array<Column> = []
    const relations: Array<string> = []
    for (const statement of statementsOf(body)) {
      const [, attribute = "", annotation = "", value = ""] =
        /^\s+(\w+)\s*(?::\s*([^=\n]+?))?\s*(?:=\s*([\s\S]*))?$/u.exec(statement) ?? []
      const relationship = /^(?:[\w.]*\.)?relationship\(\s*(?:["'](\w+)["']|(\w+)\b)?/u.exec(value)
      if (String.isEmpty(attribute) || pipe(attribute, String.startsWith("__"))) {
        continue
      }
      if (relationship !== null) {
        // The related model is named in quotes, in the annotation, or as the first argument.
        const target =
          relationship[1] ??
          /Mapped\[(?:list\[|List\[|Optional\[)?["']?([A-Z]\w*)/u.exec(annotation)?.[1] ??
          relationship[2]
        relations.push(...(target === undefined ? [] : [target]))
      } else if (
        /^(?:[\w.]*\.)?(?:\w*Column|mapped_column|column_property)\(/u.test(value) ||
        /\bMapped\[/u.test(annotation)
      ) {
        const key = /foreign_?key\w*\s*[(=]\s*(?:\w+\s*=\s*)?["'](\w+)\.\w+["']|ForeignKey\w*\(\s*(\w+)\.\w+/iu.exec(
          statement
        )
        columns.push({
          name: attribute,
          references: key?.[1] ?? key?.[2],
          enumerated: /\bEnum\w*\(|\w+Enum\b|\bEnum\b/u.test(statement)
        })
      }
    }
    return table === undefined && columns.length === 0 && relations.length === 0
      ? []
      : [
          {
            name,
            table,
            // A base is named by the last part of its dotted name, without type arguments.
            bases: firstGroups(/(?:^|,)\s*(?:\w+\.)*(\w+)/gu)(bases),
            columns,
            relations
          }
        ]
  })

const prismaScalars = ["String", "Int", "BigInt", "Float", "Decimal", "Boolean", "DateTime", "Json", "Bytes"]
const isPrismaModel = (type: string) => /^[A-Z]/u.test(type) && !Array.contains(prismaScalars, type)

/** Prisma models: a field whose type is another model is a relation, and the rest are columns. */
const prismaDefinitions = (text: string): ReadonlyArray<Omit<Definition, "family">> =>
  Array.map(matches(/^model[ \t]+(\w+)[ \t]*\{([\s\S]*?)^\}/gmu)(text), ([, name = "", body = ""]) => {
    // The fields that hold a relation's key point at the related model.
    const keys = new Map(
      Array.flatMap(
        matches(/^\s*\w+\s+(\w+)\??[^\n]*@relation\([^)]*fields:\s*\[([^\]]+)\]/gmu)(body),
        ([, model = "", fields = ""]) =>
          Array.map(String.split(fields, ","), (field): [string, string] => [String.trim(field), model])
      )
    )
    const fields = Array.flatMap(lines(body), (line) => {
      const field = /^\s*(\w+)\s+(\w+)(?:\[\])?\??(.*)$/u.exec(line)
      return field === null || pipe(line, String.trim, String.startsWith("@@")) ? [] : [field]
    })
    return {
      name,
      table: /@@map\(\s*"(\w+)"/u.exec(body)?.[1] ?? name,
      bases: [],
      columns: Array.flatMap(fields, ([, field = "", type = "", rest = ""]) =>
        isPrismaModel(type)
          ? []
          : Array.map([field, ...firstGroups(/@map\(\s*"(\w+)"/gu)(rest)], (column) => ({
              name: column,
              references: keys.get(field),
              enumerated: false
            }))
      ),
      relations: Array.flatMap(fields, ([, , type = ""]) => (isPrismaModel(type) ? [type] : []))
    }
  })

/** The text between an opening brace just before an offset and the brace that closes it. */
const braced = (text: string, start: number) => {
  let depth = 1
  let end = start
  while (end < text.length && depth > 0) {
    depth += text[end] === "{" ? 1 : text[end] === "}" ? -1 : 0
    end += 1
  }
  return pipe(text, String.slice(start, end - 1))
}

/** Drizzle tables: each property of the table's columns object is a column, under its property name and its name in the database. */
const drizzleDefinitions = (text: string): ReadonlyArray<Omit<Definition, "family">> =>
  Array.map(
    matches(/(?:export\s+)?const\s+(\w+)\s*=\s*(?:pg|mysql|sqlite)Table\(\s*["'](\w+)["']\s*,\s*\{/gu)(text),
    (declared) => {
      const [whole, name = "", table = ""] = declared
      const columns = Array.flatMap(
        matches(/^\s*(\w+)\s*:\s*\w+\(\s*(?:["'](\w+)["'])?([^\n]*)/gmu)(braced(text, declared.index + whole.length)),
        ([, property = "", column, rest = ""]) => {
          const references = /\.references\(\s*\(\)\s*=>\s*(\w+)\./u.exec(rest)?.[1]
          return Array.map(Array.dedupe(column === undefined ? [property] : [property, column]), (each) => ({
            name: each,
            references,
            enumerated: false
          }))
        }
      )
      return { name, table, bases: [], columns, relations: [] }
    }
  )

/** The models and bases a file defines. Migrations and tests define none: a migration is the model's history, and a test's tables are not the app's. */
export const definitionsOf = ({ path, text }: Text): ReadonlyArray<Definition> => {
  const family = familyOf(path)
  if (family === undefined || family === "sql" || migrationPath.test(path) || testPath.test(path)) {
    return []
  }
  const found =
    extensionOf(path) === "prisma"
      ? prismaDefinitions(text)
      : family === "python"
        ? /__tablename__|Mapped\[|Column\(|mapped_column\(/u.test(text)
          ? pythonDefinitions(text)
          : []
        : /(?:pg|mysql|sqlite)Table\(/u.test(text)
          ? drizzleDefinitions(text)
          : []
  return Array.map(found, (definition) => ({ ...definition, family }))
}

/** Finds any of these words standing on their own. */
const wordsPattern = (words: Iterable<string>) => {
  // Longer words first, so that a word is not found as the start of a longer one.
  const sorted = Array.sort(
    Array.dedupe(Array.fromIterable(words)),
    Order.mapInput(Order.Number, (word: string) => -word.length)
  )
  const escaped = Array.map(sorted, String.replace(/[$()*+.?[\\\]^{|}]/gu, "\\$&"))
  return Array.isReadonlyArrayNonEmpty(escaped)
    ? new RegExp(`(?<!\\w)(?:${Array.join(escaped, "|")})(?!\\w)`, "gu")
    : undefined
}

/** The map of the data model from the definitions of every file: each class with a table is a model, with the columns of the classes it is built on. */
export const mapOf = (options: {
  readonly definitions: ReadonlyArray<Definition>
  /** Whether any of the files is a migration. */
  readonly migrations: boolean
}): DataModelMap => {
  const byName = Array.groupBy(options.definitions, ({ name }) => name)
  const columnsOf = (name: string, seen: ReadonlySet<string>): ReadonlyArray<Column> =>
    seen.has(name)
      ? []
      : Array.flatMap(byName[name] ?? [], (definition) => [
          ...Array.flatMap(definition.bases, (base) => columnsOf(base, new Set([...seen, name]))),
          ...definition.columns
        ])
  const models = Array.flatMap(options.definitions, (definition): Array<Model> => {
    const { table } = definition
    if (table === undefined) {
      return []
    }
    // A column declared again, such as one a model overrides from its base, is the last one declared.
    const columns = Array.fromIterable(
      new Map(Array.map(columnsOf(definition.name, new Set()), (column) => [column.name, column])).values()
    )
    const relations = Array.dedupe([
      ...definition.relations,
      ...Array.flatMap(columns, ({ references }) => (references === undefined ? [] : [references]))
    ])
    return [{ ...definition, table, columns, relations }]
  })
  const all = Array.flatMap(models, ({ columns }) => columns)
  // The foreign key that the most models have is taken to say which tenant owns a row, when at least three models and a quarter of them have it.
  const shared = pipe(
    Array.filter(all, ({ references }) => references !== undefined),
    Array.groupBy(({ name }) => name),
    Record.toEntries,
    Array.map(([name, columns]) => ({ name, count: columns.length })),
    Array.sort(Order.mapInput(Order.Number, ({ count }: { readonly count: number }) => -count)),
    Array.head
  )
  const tenantKey =
    Option.isSome(shared) && shared.value.count >= 3 && shared.value.count >= models.length / 4
      ? shared.value.name
      : undefined
  const namesOf = (column: (column: Column) => boolean) =>
    new Set(Array.map(Array.filter(all, column), ({ name }) => name))
  const aliases = new Map(
    Array.flatMap(models, ({ name, table }) => {
      const both: ReadonlySet<string> = new Set([name, table])
      return Array.map([name, table], (alias): [string, ReadonlySet<string>] => [alias, both])
    })
  )
  const namesIn = (family: Family) =>
    wordsPattern(Array.flatMap(models, (model) => (model.family === family ? [model.name, model.table] : [])))
  const python = namesIn("python")
  const script = namesIn("script")
  const sql = wordsPattern(aliases.keys())
  return {
    models,
    kinds: {
      tenant: namesOf(({ name }) => tenantName.test(name) || name === tenantKey),
      "soft-delete": namesOf(({ name }) => softDeleteName.test(name)),
      status: namesOf(({ enumerated, name }) => enumerated || statusName.test(name))
    },
    migrations: options.migrations,
    names: {
      ...(python === undefined ? {} : { python }),
      ...(script === undefined ? {} : { script }),
      ...(sql === undefined ? {} : { sql })
    },
    columns: wordsPattern(Array.map(all, ({ name }) => name)),
    aliases,
    columnNames: new Set(Array.map(all, ({ name }) => name))
  }
}

const wordsFound = (pattern: RegExp | undefined, text: string): ReadonlySet<string> =>
  new Set(pattern === undefined ? [] : Array.map(matches(pattern)(text), ([word]) => word))

/** The parts of the data model that a segment, or a whole file, touches. */
export const touchesOf =
  (map: DataModelMap) =>
  ({ path, text }: Text): Touches => {
    const family = familyOf(path)
    const names = wordsFound(family === undefined ? undefined : map.names[family], text)
    const defines =
      !migrationPath.test(path) &&
      (family === "python"
        ? /^[ \t]+__tablename__[ \t]*(?::[^=\n]*)?=/mu.test(text)
        : /(?:pg|mysql|sqlite)Table\(|^model[ \t]+\w+[ \t]*\{/mu.test(text))
    const migration = isMigration({ path, text })
    const models = names.size > 0 || defines || migration
    return {
      names,
      columns: wordsFound(map.columns, text),
      defines,
      migration,
      queries: models && queryCall.test(text),
      writes: models && writeCall.test(text),
      models
    }
  }

/** What a concept names after its prefix, such as the model in model:Order; none for a concept with no prefix. */
const named = (prefix: "model:" | "column:", concept: DataConcept) =>
  pipe(concept, String.startsWith(prefix)) ? pipe(concept, String.slice(prefix.length)) : undefined

/** Whether the map backs a concept: it holds the model or column named, a column of the kind named, or any model at all, or for migration any migration. A concept the map does not back is an LLM's or a person's guess about code that is not there. */
const backs = (map: DataModelMap, concept: DataConcept) => {
  if (concept === "migration") {
    return map.migrations || map.models.length > 0
  }
  if (concept === "models" || concept === "defines" || concept === "queries" || concept === "writes") {
    return map.models.length > 0
  }
  if (concept === "tenant" || concept === "soft-delete" || concept === "status") {
    return map.kinds[concept].size > 0
  }
  const model = named("model:", concept)
  return model === undefined ? map.columnNames.has(named("column:", concept) ?? concept) : map.aliases.has(model)
}

/** Whether a segment touches a concept. */
const touchesConcept = (map: DataModelMap, concept: DataConcept, touches: Touches): boolean => {
  if (
    concept === "models" ||
    concept === "defines" ||
    concept === "queries" ||
    concept === "writes" ||
    concept === "migration"
  ) {
    return touches[concept]
  }
  if (concept === "tenant" || concept === "soft-delete" || concept === "status") {
    return Array.some(Array.fromIterable(map.kinds[concept]), (column) => touches.columns.has(column))
  }
  const model = named("model:", concept)
  return model === undefined
    ? touches.columns.has(named("column:", concept) ?? concept)
    : Array.some(Array.fromIterable(map.aliases.get(model) ?? []), (name) => touches.names.has(name))
}

/** A trait's data scope as the code backs it: whether a segment touches any concept the map backs, and the concepts set aside for not being backed. A scope none of whose concepts are backed has no test, and the trait is checked against every segment. */
export const scopeOf =
  (map: DataModelMap) =>
  (
    data: TraitData
  ): { readonly test: ((touches: Touches) => boolean) | undefined; readonly setAside: ReadonlyArray<DataConcept> } => {
    const concepts = Array.ensure(data)
    const backed = Array.filter(concepts, (concept) => backs(map, concept))
    return {
      test: Array.isReadonlyArrayNonEmpty(backed)
        ? (touches) => Array.some(backed, (concept) => touchesConcept(map, concept, touches))
        : undefined,
      setAside: Array.filter(concepts, (concept) => !backs(map, concept))
    }
  }

/** Reads the map from a run's files, and finds what each segment touches, remembering both by a digest of each file's path and text, so that the same file is not looked through twice in a run, nor in the two walks of an estimate. */
export interface Mapper {
  readonly map: (files: Files) => Effect.Effect<DataModelMap, StorageError, Digest.Digest>
  readonly touches: (map: DataModelMap) => (segment: Text) => Effect.Effect<Touches, never, Digest.Digest>
}

// Files are read a few at a time, as a run reads them.
const filesAtOnce = 4

/** Makes a mapper that remembers what it found, for as long as it is kept. */
export const remembering = Effect.sync((): Mapper => {
  const read = new Map<string, { readonly definitions: ReadonlyArray<Definition>; readonly migration: boolean }>()
  const touched = new WeakMap<DataModelMap, Map<string, Touches>>()
  return {
    map: Effect.fnUntraced(function* (files) {
      const paths = yield* files.paths
      const each = yield* Effect.forEach(
        paths,
        Effect.fnUntraced(function* (path) {
          const source = yield* files.read(path)
          if (Option.isNone(source)) {
            return { definitions: [], migration: false }
          }
          const file = { path, text: source.value.text }
          const key = yield* hash(file)
          const known = read.get(key)
          if (known !== undefined) {
            return known
          }
          const result = { definitions: definitionsOf(file), migration: isMigration(file) }
          read.set(key, result)
          return result
        }),
        { concurrency: filesAtOnce }
      )
      return mapOf({
        definitions: Array.flatMap(each, ({ definitions }) => definitions),
        migrations: Array.some(each, ({ migration }) => migration)
      })
    }),
    touches: (map) =>
      Effect.fnUntraced(function* (segment) {
        const known = touched.get(map) ?? new Map<string, Touches>()
        touched.set(map, known)
        const key = yield* hash({ path: segment.path, text: segment.text })
        const found = known.get(key)
        if (found !== undefined) {
          return found
        }
        const touches = touchesOf(map)(segment)
        known.set(key, touches)
        return touches
      })
  }
})
