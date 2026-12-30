import Fs from "node:fs"
import Path from "node:path"
import { fileURLToPath } from "node:url"

import { pipe } from "effect/Function"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as String from "effect/String"
import type { Context } from "vite-plus/lint/plugins"

export interface PackageInfo {
  readonly directory: string
  readonly name: string
}

const packageInfoByDirectory = MutableHashMap.empty<string, PackageInfo | null>()

const normalizePath = (value: string) => (pipe(value, String.startsWith("file://")) ? fileURLToPath(value) : value)

/** The nearest package at or above a directory, looking no higher than the linter's working directory. */
export const findPackageInfo = (context: Context, from: string): PackageInfo | null => {
  const cwd = normalizePath(context.cwd)
  let directory = from
  const { root } = Path.parse(cwd)

  while (directory !== root) {
    const cached = pipe(MutableHashMap.get(packageInfoByDirectory, directory), Option.getOrUndefined)

    if (cached !== undefined && cached !== null) {
      return cached
    }
    const packageJsonPath = Path.join(directory, "package.json")

    if (Fs.existsSync(packageJsonPath)) {
      const packageJson = pipe(
        Fs.readFileSync(packageJsonPath, "utf8"),
        S.decodeOption(S.fromJsonString(S.Struct({ name: S.String }))),
        Option.getOrUndefined
      )
      const packageInfo = packageJson !== undefined ? { directory, name: packageJson.name } : null
      MutableHashMap.set(packageInfoByDirectory, directory, packageInfo)

      if (packageInfo !== null) {
        return packageInfo
      }
    } else {
      MutableHashMap.set(packageInfoByDirectory, directory, null)
    }

    if (directory === cwd) {
      return null
    }
    directory = Path.dirname(directory)
  }

  return null
}

/** The directory of the file being linted. */
export const fileDirectory = (context: Context) => pipe(context.filename, normalizePath, Path.dirname)
