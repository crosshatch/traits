import { Schema as S } from "effect"

export const isKebabCasePattern = S.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
