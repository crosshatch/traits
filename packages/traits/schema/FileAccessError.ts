import * as PlatformError from "effect/PlatformError"
import * as S from "effect/Schema"

/** A failure to read or decode a file. */
export type FileAccessError = typeof FileAccessError.Type
export const FileAccessError = S.Union([S.instanceOf(PlatformError.PlatformError), S.instanceOf(S.SchemaError)])
