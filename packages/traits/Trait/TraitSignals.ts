import { Array, Schema as S, String } from "effect"

import { isNonBlankPattern } from "../util/checks/isNonBlankPattern.ts"

/** A word, or the start of one, that the path or text of what a trait applies to almost always contains, such as a noun of its subject, a library's name, or part of a file name. Letter case does not count, so "paginat" is found in Paginated and pagination alike. */
export type TraitSignal = typeof TraitSignal.Type
export const TraitSignal = S.String.check(isNonBlankPattern, S.isMaxLength(200))
  .pipe(S.brand("traits/TraitSignal"))
  .annotate({
    description:
      'A word, or the start of one, that the path or text of what a trait applies to almost always contains, such as a noun of its subject, a library\'s name, or part of a file name. Letter case does not count, so "paginat" is found in Paginated and pagination alike.'
  })

/** What the path or text of what a trait applies to almost always contains: one signal, or a list of signals of which any one is enough. */
export type TraitSignals = typeof TraitSignals.Type
export const TraitSignals = S.Union([TraitSignal, S.NonEmptyArray(TraitSignal).check(S.isMaxLength(50))]).annotate({
  description:
    "What the path or text of what a trait applies to almost always contains: one signal, or a list of at most 50 signals of which any one is enough."
})

/** A file's path and some of its text, as anchors and signals are looked for in them: the text as written for anchors, and both in lowercase for signals, made once however many traits look. */
export interface Searched {
  readonly text: string
  readonly lowercasePath: string
  readonly lowercaseText: string
}

/** What is looked in: text from the file at this path, relative to the workspace root. */
export const searched = ({ path, text }: { readonly path: string; readonly text: string }): Searched => ({
  text,
  lowercasePath: String.toLowerCase(path),
  lowercaseText: String.toLowerCase(text)
})

/** Whether the path or the text contains any one of the signals, whatever its letter case. */
export const containsSignal = (signals: TraitSignals): ((searched: Searched) => boolean) => {
  const list = Array.map(Array.ensure(signals), String.toLowerCase)
  return ({ lowercasePath, lowercaseText }) =>
    Array.some(list, (signal) => String.includes(signal)(lowercasePath) || String.includes(signal)(lowercaseText))
}
