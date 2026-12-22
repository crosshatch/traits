import { FilePin as Pin, ResolvedFile as Resolved } from "../schema/index.ts"

export { Input } from "../schema/index.ts"
export * from "./InputResolver.ts"

export type FilePin = Pin.FilePin
export const { FilePin, pin } = Pin

export type ResolvedFile<T> = Resolved.ResolvedFile<T>
export const { ResolvedFile, resolve } = Resolved
