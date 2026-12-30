import Fs from "node:fs"
import { createRequire } from "node:module"
import Path from "node:path"

import { pipe } from "effect/Function"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as String from "effect/String"
import { parseSync } from "oxc-parser"

/** The module specifier behind a barrel export, and the name it has there when it is not the whole module. */
export type BarrelExport =
  | { readonly kind: "namespace"; readonly source: string }
  | { readonly kind: "named"; readonly source: string; readonly name: string }

const EXTENSION = /\.[cm]?[jt]s$/u

const barrelExportsByFile = MutableHashMap.empty<string, ReadonlyMap<string, BarrelExport>>()

const resolveFrom = (filename: string) => {
  const require = createRequire(filename)
  return (specifier: string) => Result.getOrNull(Result.try(() => require.resolve(specifier)))
}

/**
 * Map each name `barrel` re-exports to the public module specifier it comes from, resolving packages from `filename`.
 * Re-exports whose module is not reachable as `<barrel>/<path>` are omitted. Null when the barrel does not resolve.
 */
export const resolveBarrelExports = (barrel: string, filename: string): ReadonlyMap<string, BarrelExport> | null => {
  const resolve = resolveFrom(filename)
  const barrelFile = resolve(barrel)
  if (barrelFile === null) {
    return null
  }
  const cached = pipe(MutableHashMap.get(barrelExportsByFile, barrelFile), Option.getOrNull)
  if (cached !== null) {
    return cached
  }

  const exports = new Map<string, BarrelExport>()
  const { module } = parseSync(barrelFile, Fs.readFileSync(barrelFile, "utf8"))
  for (const { entries } of module.staticExports) {
    for (const { exportName, importName, moduleRequest } of entries) {
      if (moduleRequest === null || exportName.name === null || !pipe(moduleRequest.value, String.startsWith("./"))) {
        continue
      }
      const source = `${barrel}/${pipe(moduleRequest.value, String.slice("./".length), String.replace(EXTENSION, ""))}`
      if (resolve(source) !== Path.resolve(Path.dirname(barrelFile), moduleRequest.value)) {
        continue
      }
      // Widened because the parser declares the kinds as an ambient const enum, which isolated modules cannot read.
      const kind: string = importName.kind
      if (kind === "All") {
        exports.set(exportName.name, { kind: "namespace", source })
      } else if (kind === "Name" && importName.name !== null) {
        exports.set(exportName.name, { kind: "named", source, name: importName.name })
      }
    }
  }

  MutableHashMap.set(barrelExportsByFile, barrelFile, exports)
  return exports
}
