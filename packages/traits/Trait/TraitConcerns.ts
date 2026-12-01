import { Array, Schema as S } from "effect"

/**
 * A fact about a file or a segment of one that is found from its path and text alone, without asking a model. Prototype for discussion: the list is meant to grow as fact finders are added.
 *
 * - The language it is written in: typescript, javascript, python, markdown, shell, sql, json, yaml, styles (CSS and its dialects), template (HTML and text templates). code is any programming language.
 * - A framework or library the file imports: react, react-native, next, zod, effect, fastapi, sqlalchemy, pydantic, alembic, pytest, vitest, jest.
 * - The kind of file: test, migration, config, docs, script.
 * - The kind of code a segment holds, or a whole file when it is not divided: react-component, react-hook, route-handler, orm-model, schema (a validation or serialization schema), type-definitions, imports (nothing but imports and re-exports).
 * - any, which every segment has.
 */
export type StructureTag = typeof StructureTag.Type
export const StructureTag = S.Literals([
  "any",
  "code",
  "typescript",
  "javascript",
  "python",
  "markdown",
  "shell",
  "sql",
  "json",
  "yaml",
  "styles",
  "template",
  "react",
  "react-native",
  "next",
  "zod",
  "effect",
  "fastapi",
  "sqlalchemy",
  "pydantic",
  "alembic",
  "pytest",
  "vitest",
  "jest",
  "test",
  "migration",
  "config",
  "docs",
  "script",
  "react-component",
  "react-hook",
  "route-handler",
  "orm-model",
  "schema",
  "type-definitions",
  "imports"
]).annotate({
  description:
    "A fact about a file or a segment of one that is found from its path and text alone, without asking a model: its language, a framework it imports, the kind of file, or the kind of code it holds; any is a fact of every segment."
})

/** The structure a trait is about: one fact, or a list of them of which any one is enough. */
export type TraitConcerns = typeof TraitConcerns.Type
export const TraitConcerns = S.Union([StructureTag, S.NonEmptyArray(StructureTag)]).annotate({
  description: "The structure a trait is about: one fact, or a list of them of which any one is enough."
})

/** Whether a segment with these facts is one the trait is about: it has any one of the facts the trait concerns. */
export const concernsFacts =
  (concerns: TraitConcerns) =>
  (facts: ReadonlySet<StructureTag>): boolean =>
    Array.some(Array.ensure(concerns), (tag) => tag === "any" || facts.has(tag))
