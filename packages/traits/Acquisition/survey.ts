import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as String from "effect/String"

import { GitFiles, GitRoot } from "../Git/index.ts"
import { Digest, GlobPatterns, type WorkspaceDirectory, type WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { CurrentTraitsLock } from "../TraitsLock/index.ts"
import * as PathUtil from "../util/PathUtil.ts"
import type { AcquisitionStatus } from "./AcquisitionStatus.ts"
import type { Candidate } from "./Candidate.ts"

/**
 * Whether a path is that of a trait file from outside the project's own files: one Git does not list for the project,
 * outside Git's internals, that disable does not cover.
 */
export const isOutside =
  (params: { readonly listed: ReadonlySet<WorkspacePath>; readonly disabled: (file: WorkspacePath) => boolean }) =>
  (file: WorkspacePath) =>
    Trait.TraitLocation.isFile(file) && !GitFiles.isInternal(file) && !params.listed.has(file) && !params.disabled(file)

/**
 * Where every trait file from outside the project's own files stands. It looks in the places the files with rulings
 * came from, and in the directory given, for trait files Git does not list for the project: those of submodules and of
 * ignored directories such as node_modules. The place a file came from is its submodule or its package, or failing
 * both the directory it lies in. Links to the project's own files are passed over, and so is a .trait file that does not
 * parse as a trait unless a ruling names it. A ruling no longer applies, and its file counts as removed, when the
 * file has become one of the project's own, or is missing while the place it came from is still there: its submodule
 * has content, its package is installed, or, for any other directory, the top-level directory it lies in exists.
 * Nothing is stored, so each call reflects the files as they are.
 */
export const survey = Effect.fn("Acquisition.survey")(function* (directory?: WorkspaceDirectory) {
  const { disable } = yield* CurrentTraitsConfig
  const { enabled, disabled } = yield* CurrentTraitsLock
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { files, submodules } = yield* GitFiles.CurrentListing
  const source = (file: WorkspacePath) =>
    Array.findFirst(submodules, (submodule) => String.startsWith(file, `${submodule}/`)).pipe(
      Option.orElse(() => Option.fromNullishOr(/^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/u.exec(file)?.[0]))
    )
  const origin = (file: WorkspacePath) =>
    source(file).pipe(
      Option.orElse(() => Option.fromNullishOr(/^[^/]+(?=\/)/u.exec(file)?.[0])),
      Option.getOrElse(() => ".")
    )
  const listed = new Set(files)
  const outside = isOutside({ listed, disabled: GlobPatterns.covering(disable) })
  const recorded = [...Record.keys(enabled), ...Record.keys(disabled)]
  const obsolete = Array.filter(
    recorded,
    (file) => !Trait.TraitLocation.isFile(file) || GitFiles.isInternal(file) || listed.has(file)
  )
  const directories = Array.dedupe([
    ...Array.flatMap(recorded, (file) =>
      Option.match(source(file), {
        onSome: Array.of,
        onNone: () => Trait.TraitLocation.directoriesWithTraits([file])
      })
    ),
    ...(directory === undefined ? [] : [directory])
  ])
  const found = yield* Effect.forEach(
    directories,
    (directory) =>
      fs.readDirectory(path.join(root, directory), { recursive: true }).pipe(
        Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(Array.empty<string>())),
        Effect.map(
          Array.flatMap((name) => {
            const relative = pipe(name, PathUtil.slashed(path))
            return /(?:^|\/)node_modules\//u.test(relative)
              ? []
              : [directory === "." ? relative : `${directory}/${relative}`]
          })
        )
      ),
    { concurrency: 4 }
  )
  const surveyed = pipe(
    [...recorded, ...Array.flatten(found)],
    Array.dedupe,
    Array.filter(outside),
    Array.sort(String.Order)
  )
  const judged = new Set(recorded)
  const read = yield* Effect.forEach(
    surveyed,
    Effect.fnUntraced(function* (file) {
      const target = yield* fs
        .realPath(path.join(root, file))
        .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
      const own = target !== undefined && listed.has(pipe({ from: root, to: target }, PathUtil.relative(path)))
      const resolved = yield* Effect.result(Trait.read(file))
      if (Result.isFailure(resolved)) {
        const entries =
          target === undefined && judged.has(file)
            ? yield* fs
                .readDirectory(path.join(root, origin(file)))
                .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(Array.empty<string>())))
            : []
        return { file, own, definition: Result.fail(Array.isReadonlyArrayNonEmpty(entries)) }
      }
      const { content } = resolved.success
      return yield* pipe(
        content,
        Digest.fromJson(Trait.Trait),
        Effect.map((digest) => ({ file, own, definition: Result.succeed({ trait: content, digest }) }))
      )
    }),
    { concurrency: 16 }
  )
  const status = {
    enabled: Array.empty<WorkspacePath>(),
    disabled: Array.empty<WorkspacePath>(),
    pending: Array.empty<Candidate>(),
    unreadable: Array.empty<WorkspacePath>(),
    removed: Array.fromIterable(obsolete)
  }
  for (const { file, own, definition } of read) {
    if (own) {
      continue
    }
    if (Result.isFailure(definition)) {
      if (definition.failure) {
        status.removed.push(file)
      } else if (judged.has(file)) {
        status.unreadable.push(file)
      }
      continue
    }
    const { trait, digest } = definition.success
    const wasEnabled = Record.get(enabled, file)
    const wasDisabled = Record.get(disabled, file)
    if (Option.contains(wasEnabled, digest)) {
      status.enabled.push(file)
    } else if (Option.contains(wasDisabled, digest)) {
      status.disabled.push(file)
    } else {
      status.pending.push({
        path: file,
        digest,
        trait,
        ...(Option.isSome(wasEnabled) && { previous: "enabled" as const }),
        ...(Option.isNone(wasEnabled) && Option.isSome(wasDisabled) && { previous: "disabled" as const })
      })
    }
  }
  return { ...status, removed: Array.sort(status.removed, String.Order) } satisfies AcquisitionStatus
})
