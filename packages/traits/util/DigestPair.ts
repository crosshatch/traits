import type { Digest } from "../schema/index.ts"

/** Two digests, the lesser first, so a pair is the same whichever way round it is given. */
export type DigestPair = readonly [first: Digest.Digest, second: Digest.Digest]

export const make = (a: Digest.Digest, b: Digest.Digest): DigestPair => (a < b ? [a, b] : [b, a])

export const key = ([first, second]: DigestPair) => `${first}:${second}`
