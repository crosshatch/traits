import { Schema as S } from "effect"

export const isSha256HexPattern = S.isPattern(/^[0-9a-f]{64}$/u, {
  message: "Expected a SHA-256 digest as 64 lowercase hexadecimal characters."
})
