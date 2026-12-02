import { Array, Effect, Schema as S } from "effect"
import type { Digest } from "effect/crypto"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"
import { hash } from "../util/hash.ts"
import type { Trait } from "./Trait.ts"

/** Who wrote a trait's match patterns: a person, whose patterns a run trusts as they are, or a tool, whose patterns a run trusts only once a person has certified them. */
export type TraitScopeOrigin = typeof TraitScopeOrigin.Type
export const TraitScopeOrigin = S.Literals(["authored", "generated"]).annotate({
  description:
    "Who wrote a trait's match patterns: a person, whose patterns a run trusts as they are, or a tool, whose patterns a run trusts only once a person has certified them."
})

/** A digest of what a scope was certified for: the trait's subject, its assertion, and its match patterns. */
export type TraitScopeFingerprint = typeof TraitScopeFingerprint.Type
export const TraitScopeFingerprint = S.String.check(S.isPattern(/^[0-9a-f]{64}$/u))
  .pipe(S.brand("traits/TraitScopeFingerprint"))
  .annotate({
    description:
      "A digest of what a scope was certified for: the trait's subject, its assertion, and its match patterns."
  })

/** A person's word that a trait's match patterns leave out only files the trait cannot apply to. It holds only while the trait's subject, assertion, and match patterns are what they were when it was given. */
export type TraitScopeCertification = typeof TraitScopeCertification.Type
export const TraitScopeCertification = S.Struct({
  /** Who certified the scope. */
  by: S.String.check(isNonBlankPattern, S.isMaxLength(200)).annotateKey({ description: "Who certified the scope." }),
  /** When the scope was certified, as an ISO 8601 date and time. */
  at: S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}T/u), S.isMaxLength(40)).annotateKey({
    description: "When the scope was certified, as an ISO 8601 date and time."
  }),
  /** The fingerprint of the trait when it was certified. */
  fingerprint: TraitScopeFingerprint.annotateKey({ description: "The fingerprint of the trait when it was certified." })
}).annotate({
  description:
    "A person's word that a trait's match patterns leave out only files the trait cannot apply to. It holds only while the trait's subject, assertion, and match patterns are what they were when it was given."
})

/** Where a trait's match patterns came from, and whether a person has certified them. A trait with no scope has patterns a person wrote. */
export type TraitScope = typeof TraitScope.Type
export const TraitScope = S.Struct({
  origin: TraitScopeOrigin,
  /** Files, relative to the workspace root, that the trait is known to apply to, which the match patterns should let through; shown to whoever reviews the scope. */
  evidence: S.NonEmptyArray(S.String.check(isNonBlankPattern, S.isMaxLength(500)))
    .annotateKey({
      description:
        "Files, relative to the workspace root, that the trait is known to apply to, which the match patterns should let through; shown to whoever reviews the scope."
    })
    .pipe(S.optionalKey),
  /** The certification of the match patterns; omitted while no person has certified them. */
  certified: TraitScopeCertification.annotateKey({
    description: "The certification of the match patterns; omitted while no person has certified them."
  }).pipe(S.optionalKey)
}).annotate({
  description:
    "Where a trait's match patterns came from, and whether a person has certified them. A trait with no scope has patterns a person wrote."
})

/** How far a run can trust a trait's match patterns: a person wrote them, a person certified them as they are, a tool wrote them and no person has certified them, or a person certified them but the trait has changed since. */
export type ScopeStanding = typeof ScopeStanding.Type
export const ScopeStanding = S.Literals(["Authored", "Certified", "Uncertified", "Stale"]).annotate({
  description:
    "How far a run can trust a trait's match patterns: a person wrote them, a person certified them as they are, a tool wrote them and no person has certified them, or a person certified them but the trait has changed since."
})

/** The fingerprint of a trait's scope: a digest of its subject, assertion, and match patterns, so a change to any of them asks for the scope to be certified again. Its purpose, body, and prelude do not decide where it applies, and are left out. */
export const fingerprintOf = (trait: Trait) =>
  hash({
    ...(trait.subject === undefined ? {} : { subject: trait.subject }),
    ...(trait.assertion === undefined ? {} : { assertion: trait.assertion }),
    ...(trait.match === undefined ? {} : { match: Array.ensure(trait.match) })
  }).pipe(Effect.map((digest) => TraitScopeFingerprint.make(digest)))

/** How far a run can trust the trait's match patterns. */
export const standingOf = (trait: Trait): Effect.Effect<ScopeStanding, never, Digest.Digest> => {
  const { scope } = trait
  if (scope === undefined || scope.origin === "authored") {
    return Effect.succeed("Authored")
  }
  const { certified } = scope
  if (certified === undefined) {
    return Effect.succeed("Uncertified")
  }
  return Effect.map(fingerprintOf(trait), (fingerprint) =>
    fingerprint === certified.fingerprint ? "Certified" : "Stale"
  )
}

/** Whether a run trusts match patterns of this standing to leave files out. */
export const isTrusted = (standing: ScopeStanding): boolean => standing === "Authored" || standing === "Certified"

/** What a run does with match patterns it does not trust: checks every file as though the trait had none, or leaves out what they leave out but still checks a random share of those files, from more than 0 up to 1, to report any the trait turns out to apply to. */
export type ProvisionalScopes = typeof ProvisionalScopes.Type
export const ProvisionalScopes = S.Union([
  S.Literal("ignore"),
  S.Struct({
    /** The share of the files the patterns leave out that are checked anyway. */
    audit: S.Finite.check(S.isGreaterThan(0), S.isLessThanOrEqualTo(1)).annotateKey({
      description: "The share of the files the patterns leave out that are checked anyway."
    })
  })
]).annotate({
  description:
    "What a run does with match patterns it does not trust: checks every file as though the trait had none, or leaves out what they leave out but still checks a random share of those files, from more than 0 up to 1, to report any the trait turns out to apply to."
})
