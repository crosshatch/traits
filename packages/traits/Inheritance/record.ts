import { Effect, pipe, Record } from "effect"

import { GitFiles } from "../Git/index.ts"
import { Digest, GlobPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { NotInheritableError } from "./NotInheritableError.ts"
import type { Ruling } from "./Ruling.ts"
import { StaleRulingError } from "./StaleRulingError.ts"
import { isOutside } from "./survey.ts"

/**
 * Saves a ruling on one trait file in the project's configuration, in place of any earlier ruling on it, and
 * gives the rulings as they then stand. Fails when the path is not that of a trait file from outside the project's
 * own files, or when the ruling names a definition the file no longer holds. A ruling that names none is on the
 * definition the file holds now, which is how a ruling already given is changed. The configuration is locked from read to write, so rulings recorded at once are all kept, and it is written as
 * updateInheritance describes.
 */
export const record = Effect.fn("Inheritance.record")(function* ({ path: file, digest, enabled: enable }: Ruling) {
  const { exclude } = yield* TraitsConfig.CurrentTraitsConfig
  const tracked = yield* GitFiles.list
  const listed = new Set(tracked)
  if (!pipe(file, isOutside({ listed, excluded: GlobPatterns.covering(exclude) }))) {
    return yield* NotInheritableError.make({ path: file })
  }
  const { content } = yield* Trait.read(file)
  const current = yield* pipe(content, Digest.fromJson(Trait.Trait))
  if (digest !== undefined && current !== digest) {
    return yield* StaleRulingError.make({ path: file })
  }
  const { current: rulings } = yield* TraitsConfig.updateInheritance(({ enabled, disabled }) => ({
    enabled: enable ? { ...enabled, [file]: current } : Record.remove(enabled, file),
    disabled: enable ? Record.remove(disabled, file) : { ...disabled, [file]: current }
  }))
  return rulings
})
