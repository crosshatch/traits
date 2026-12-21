import { PlatformError, Schema as S } from "effect"

export type FileAccessError = typeof FileAccessError.Type
export const FileAccessError = S.Union([S.instanceOf(PlatformError.PlatformError), S.instanceOf(S.SchemaError)])
