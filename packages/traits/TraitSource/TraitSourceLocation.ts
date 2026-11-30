import { Effect, Schema as S } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

const isRelativePathPattern = S.isPattern(/^(?!\/)(?!(?:.*\/)?\.\.(?:\/|$))[^\\]+$/u, {
  message: "Expected a relative path without .. segments or backslashes."
})

const isNotGitOptionPattern = S.isPattern(/^(?!-)/u, {
  message: "Expected a value that does not start with a hyphen, which Git would read as an option."
})

const isWithoutCredentialsPattern = S.isPattern(/^(?!https?:\/\/[^/]*@)/iu, {
  message: "Expected a repository URL without a username, password, or token in it."
})

export type TraitSourceLocation = typeof TraitSourceLocation.Type
export const TraitSourceLocation = S.TaggedUnion({
  Local: {
    path: S.String.check(isNonBlankPattern, S.isMaxLength(2_000))
      .annotateKey({
        description:
          "The directory of trait files, as an absolute path or one relative to the directory of the configuration that declares the source; traits when omitted."
      })
      .pipe(S.withDecodingDefaultKey(Effect.succeed("traits")))
  },
  Git: {
    url: S.String.check(
      isNonBlankPattern,
      isNotGitOptionPattern,
      isWithoutCredentialsPattern,
      S.isMaxLength(2_000)
    ).annotateKey({
      description:
        "A repository Git can clone, such as https://github.com/crosshatch/traits. It holds no password or token: the host supplies the account."
    }),
    ref: S.String.check(isNonBlankPattern, isNotGitOptionPattern, S.isMaxLength(500))
      .annotateKey({
        description: "The branch, tag, or commit to take the traits from; the repository's default branch when omitted."
      })
      .pipe(S.optionalKey),
    path: S.String.check(isRelativePathPattern, S.isMaxLength(2_000))
      .annotateKey({
        description:
          "The directory within the repository holding the trait files; traits when omitted, and . for the repository's root."
      })
      .pipe(S.withDecodingDefaultKey(Effect.succeed("traits"))),
    trusted: S.Boolean.annotateKey({
      description:
        "Whether the source is refreshed before every run, as for an organization's security traits, and not only when asked; false when omitted."
    }).pipe(S.withDecodingDefaultKey(Effect.succeed(false)))
  }
}).annotate({
  description: "Where a source's traits are kept: a directory on this machine, or a directory of a Git repository."
})
