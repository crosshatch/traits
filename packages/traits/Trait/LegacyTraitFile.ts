import { Array, Effect, Option, pipe, Predicate, Schema as S, String } from "effect"

import { Trait } from "./Trait.ts"
import * as TraitFile from "./TraitFile.ts"

/** The frontmatter of a trait file written for traits 0.5 and earlier, whose requirement is now the assertion, and whose applicability now ends the assertion. */
const LegacyFrontmatter = S.Struct({
  name: S.String,
  subject: S.String,
  requirement: S.String,
  applicability: S.String.pipe(S.optionalKey),
  purpose: S.String,
  prelude: S.Union([S.NonEmptyArray(S.String), S.String]).pipe(S.optionalKey)
})

/** Converts the text of a trait file written for traits 0.5 and earlier into its trait in the current format, without changing its wording; none when the text is not in that format, as a file already in the current format is not. The result is checked against the current trait schema, so a field too long for it is reported rather than written. */
export const migrate = Effect.fn("LegacyTraitFile.migrate")(function* (text: string) {
  const { yaml, body } = yield* TraitFile.parseParts(text)
  // Only the earlier format has a requirement, so its presence tells the two formats apart.
  if (!Predicate.hasProperty(yaml, "requirement")) {
    return Option.none()
  }
  const legacy = yield* pipe(
    yaml,
    S.decodeUnknownEffect(LegacyFrontmatter, { onExcessProperty: "error" }),
    Effect.mapError((cause) =>
      TraitFile.TraitFileParseError.make({
        problem: `its frontmatter does not match the earlier trait schema: ${cause.message}.`
      })
    )
  )
  const requirement = String.trim(legacy.requirement)
  const trait = yield* pipe(
    {
      name: legacy.name,
      subject: String.trim(legacy.subject),
      assertion:
        legacy.applicability === undefined
          ? requirement
          : `${requirement}\n\nApplicability: ${String.trim(legacy.applicability)}`,
      purpose: String.trim(legacy.purpose),
      ...(legacy.prelude === undefined
        ? {}
        : {
            prelude: Predicate.isString(legacy.prelude)
              ? String.trim(legacy.prelude)
              : Array.map(legacy.prelude, String.trim)
          }),
      ...(body === "" ? {} : { body })
    },
    S.decodeEffect(Trait),
    Effect.mapError((cause) =>
      TraitFile.TraitFileParseError.make({
        problem: `once migrated, it does not fit the current trait schema: ${cause.message}.`
      })
    )
  )
  return Option.some(trait)
})
