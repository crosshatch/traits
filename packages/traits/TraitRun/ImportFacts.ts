import { Array, Option, pipe, Record, String } from "effect"

import type { UsedModule } from "../Trait/TraitUses.ts"

/** One name a file imports: from which module, under which name the module exports it, and the name the file refers to it by. */
export interface ImportBinding {
  /** The module, as the file names it, or as a path relative to the workspace root, without an extension, when the file names it relative to itself. */
  readonly module: string
  /** The name the module exports it under; * for the whole module, as with import * as x, and default for its default export. */
  readonly imported: string
  /** The name the file refers to it by; none for an import made only for its effects, or one whose name is not known, which counts as used by every segment. */
  readonly local: string | undefined
}

/** Reads the imports of a file by its path, relative to the workspace root, and its text; none when the file is in a language that is not read, or does not parse, so that nothing is left out of it. */
export type ImportScan = (file: string, text: string) => Option.Option<ReadonlyArray<ImportBinding>>

const identifier = /[A-Za-z_$][\w$]*/gu
const member = /([A-Za-z_$][\w$]*)\s*\??\.\s*([A-Za-z_$][\w$]*)/gu

/** The modules a segment of a file refers to something imported from, read from the names in its text. A segment that refers to none of the file's imported names, such as a helper that only uses what it is given, is taken to use all of them, since a name can reach it in ways the text does not show. Names in comments and strings count as well, which can only keep a trait in. */
export const usedModules =
  (bindings: ReadonlyArray<ImportBinding>) =>
  (text: string): ReadonlyArray<UsedModule> => {
    const names = new Set(Array.map(Array.fromIterable(String.matchAll(identifier)(text)), ([name]) => name))
    // Members read from a namespace or a default import, such as Schema in Effect.Schema.
    const members = new Map<string, Set<string>>()
    for (const [, object, property] of String.matchAll(member)(text)) {
      if (object !== undefined && property !== undefined) {
        members.set(object, (members.get(object) ?? new Set()).add(property))
      }
    }
    const referred = Array.filter(bindings, ({ local }) => local !== undefined && names.has(local))
    const used = Array.isReadonlyArrayNonEmpty(referred)
      ? [...referred, ...Array.filter(bindings, ({ local }) => local === undefined)]
      : bindings
    return pipe(
      used,
      Array.groupBy(({ module }) => module),
      Record.toEntries,
      Array.map(([module, of]) => ({
        module,
        names: new Set(
          Array.flatMap(of, ({ imported, local }) => [
            imported,
            ...(local !== undefined && (imported === "*" || imported === "default")
              ? Array.fromIterable(members.get(local) ?? [])
              : [])
          ])
        )
      }))
    )
  }
