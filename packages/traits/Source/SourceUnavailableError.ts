import { Schema as S } from "effect"

export class SourceUnavailableError extends S.TaggedError<SourceUnavailableError>()("SourceUnavailableError", {
  cause: S.Defect()
    .annotateKey({
      description:
        "The underlying failure, when there is one, such as the repository being unreachable or a file being unreadable."
    })
    .pipe(S.optionalKey)
}) {
  override get message() {
    return "The trait source could not be reached or read."
  }
}
