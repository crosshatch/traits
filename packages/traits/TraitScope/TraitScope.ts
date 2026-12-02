import { Array, Effect, Function, Number, Option, Order, pipe, Record, Schema as S, String } from "effect"

import type { Trait } from "../Trait/Trait.ts"
import { containsAnchor, TraitAnchors } from "../Trait/TraitAnchors.ts"
import { matchesFile, TraitMatch } from "../Trait/TraitMatch.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import { containsSignal, type Searched, searched, TraitSignals } from "../Trait/TraitSignals.ts"
import type { Files } from "../TraitRun/TraitRun.ts"

/** What an agent proposed to narrow a trait to, for a person to review before it is written: match patterns, and anchors or else signals, each only where the trait had none. A field left out was not proposed, or was turned away for the reason given. */
export interface ScopeProposal {
  readonly name: TraitName
  readonly match?: TraitMatch | undefined
  readonly anchors?: TraitAnchors | undefined
  readonly signals?: TraitSignals | undefined
  /** Why the agent proposed what it did, in its own words. */
  readonly reason?: string | undefined
  /** What was turned away, and why, such as patterns that match no project file. */
  readonly problems: ReadonlyArray<string>
  /** How many of the project's files the trait would be checked against, of how many, with the proposed match patterns. */
  readonly files: { readonly matched: number; readonly of: number }
}

/** The agent could not propose a scope for some traits, such as when it failed or its reply was not the JSON asked for. */
export class ScopeAgentError extends S.TaggedError<ScopeAgentError>()("ScopeAgentError", {
  reason: S.String.annotateKey({ description: "What went wrong, as the agent or its host reported it." })
}) {
  override get message() {
    return `The agent could not propose a scope: ${this.reason}`
  }
}

// Enough of a trait's body for its examples to show what it is about, without flooding the agent.
const bodyLength = 1_500
// Enough directories to show how a large repository is laid out, in a page or two.
const directoriesShown = 150
const extensionsShown = 25

const countsOf = (keys: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(keys, (key) => key),
    Record.map((group) => group.length),
    Record.toEntries,
    Array.sortWith(([, count]) => count, Order.flip(Order.Number))
  )

const extensionOf = (path: string) => {
  const name = pipe(path, String.split("/"), Array.lastNonEmpty)
  return pipe(
    String.lastIndexOf(".")(name),
    Option.filter((dot) => dot > 0),
    Option.match({ onNone: () => "(none)", onSome: (dot) => pipe(name, String.slice(dot)) })
  )
}

const formatCount = (count: number) => count.toLocaleString("en-US")

/** A short account of how the project's files are laid out: how many there are, of which kinds, and how many are under each of its largest directories, up to four levels down. */
export const layoutOf = (paths: ReadonlyArray<string>): string => {
  const extensions = pipe(
    countsOf(Array.map(paths, extensionOf)),
    Array.take(extensionsShown),
    Array.map(([extension, count]) => `${extension} ${formatCount(count)}`),
    Array.join(", ")
  )
  const directories = pipe(
    paths,
    Array.flatMap((path) => {
      const parts = Array.dropRight(String.split(path, "/"), 1)
      return Array.makeBy(Number.min(parts.length, 4), (depth) => `${Array.join(Array.take(parts, depth + 1), "/")}/`)
    }),
    countsOf,
    Array.take(directoriesShown),
    Array.sortWith(([directory]) => directory, Order.String),
    Array.map(([directory, count]) => `${directory} ${formatCount(count)}`)
  )
  return Array.join(
    [
      `Files: ${formatCount(paths.length)}`,
      `By extension: ${extensions}`,
      `Largest directories, with the files under each:`,
      ...directories
    ],
    "\n"
  )
}

/** The fields an agent is asked to propose for a trait first: those it does not have yet, where signals stand in for anchors. */
const missingOf = (trait: Trait) => [
  ...(trait.match === undefined ? ["match"] : []),
  ...(trait.anchors === undefined && trait.signals === undefined ? ["anchors"] : [])
]

/** Whether a trait could be narrowed further: it has an assertion to check, and no match patterns, or neither anchors nor signals, yet. */
export const isUnscoped = (trait: Trait) =>
  trait.assertion !== undefined && Array.isReadonlyArrayNonEmpty(missingOf(trait))

/** What an agent is shown of a trait. */
const shownOf = (trait: Trait) => ({
  name: trait.name,
  subject: trait.subject,
  assertion: trait.assertion,
  purpose: trait.purpose,
  ...(trait.match === undefined ? {} : { match: trait.match }),
  ...(trait.anchors === undefined ? {} : { anchors: trait.anchors }),
  checkedAgainst: trait.prelude === undefined ? "each piece of a file" : "whole files",
  ...(trait.body === undefined ? {} : { body: pipe(trait.body, String.slice(0, bodyLength)) })
})

/** The instructions an agent is given to propose signals for traits that have no anchors: words that the path or text of code about each trait contains, whatever their letter case. */
export const signalsInstructions = (options: {
  readonly traits: ReadonlyArray<Trait>
  readonly layout: string
}): string =>
  String.trim(
    String.stripMargin(`
    |You are proposing signals for traits: rules that an automated checker applies to this repository's code. For each trait and each piece of code, the checker asks a model whether the trait applies, which costs money. JavaScript and TypeScript files are checked in pieces, one per top-level statement (a run of imports, a function, a class, a component) with its comments, and every other file whole; a trait checked against whole files has its signals looked for in the whole file.
    |
    |The checker asks about a piece only when its file's path or its text contains at least one of the trait's signals. Letter case does not count, and a signal is found anywhere in a word, so the stem "paginat" finds pagination, paginate, and PaginatedList.
    |
    |For each trait, give signals: lowercase words or stems that together are in the path or text of at least 99 in 100 of the pieces the trait could apply to, while leaving out as much unrelated code as possible. Good signals are the nouns and verbs of the trait's subject and their stems; the names of the libraries, APIs, hooks, decorators, components, or CSS that such code uses; and parts of file names. Include every synonym and spelling that code in this repository uses for them. Prefer several broad signals to one narrow one.
    |
    |Give null when no list of words can cover the subject, because it is about any code, such as naming, comments, error handling, control flow, or tests in general, or because code can express it in any words.
    |
    |A wrong signal list silently hides real problems, while a missing one only costs money. So look at the repository first: the layout below, and, read-only, search it for one to three files where each trait's subject clearly occurs today. Check that each of those files contains one of the signals in the code the trait applies to, and add signals where it does not. Only read. Never change any file.
    |
    |How the repository is laid out:
    |${options.layout}
    |
    |Traits, as JSON:
    |${JSON.stringify(Array.map(options.traits, shownOf), null, 2)}
    |
    |Reply with only this JSON, with one entry for each trait, and no other text:
    |{"traits":[{"name":"<trait name>","signals":["<lowercase word or stem>"] or null,"reason":"<one short sentence>"}]}
    `)
  )

/** The instructions an agent is given to propose a scope for some traits, with how the project is laid out. */
export const instructions = (options: { readonly traits: ReadonlyArray<Trait>; readonly layout: string }): string => {
  const traits = Array.map(options.traits, (trait) => ({ ...shownOf(trait), propose: missingOf(trait) }))
  return String.trim(
    String.stripMargin(`
    |You are proposing cheap filters for traits: rules that an automated checker applies to this repository's code. For each trait and each piece of code, the checker asks a model whether the trait applies, which costs money. Two optional fields let it skip that question at no cost:
    |
    |- match: glob patterns, relative to the repository root, for the files a trait can apply to. * matches within one name, ** across directories, and {a,b} either alternative. A file no pattern matches is never checked against the trait.
    |- anchors: plain text, not a pattern, of which everything the trait applies to contains at least one, such as an identifier, an import path, a decorator, a function or component name, or a CSS class. Letter case counts. JavaScript and TypeScript files are checked in pieces, one per top-level statement (a run of imports, a function, a class, a component) with its comments, and every other file whole; a trait checked against whole files has its anchors looked for in the whole file. A piece that contains none of the anchors is never checked against the trait.
    |
    |A wrong filter silently hides real problems, while a missing one only costs money. So:
    |- Look at the repository first: the layout below, and, read-only, list directories or read a few files where you need to. Base patterns on paths that exist, broad enough to cover files later added in the same places.
    |- Give match only when the trait can apply to certain files alone, such as one language, framework, kind of file, or part of the repository. When it can apply to any file, give null.
    |- Give anchors when the trait is about a specific library, API, function, component, class, decorator, module, setting, or CSS class: list the names that code about it would use, including the module or package it comes from, aliases, and related names, so that a piece of code it applies to almost always contains one. Give null when the subject is a general concept, such as naming, structure, error handling, or consistency, that code can express in any words.
    |- Only read. Never change any file. Propose only the fields each trait lists under propose.
    |
    |How the repository is laid out:
    |${options.layout}
    |
    |Traits, as JSON:
    |${JSON.stringify(traits, null, 2)}
    |
    |Reply with only this JSON, with one entry for each trait, and no other text:
    |{"traits":[{"name":"<trait name>","match":["<glob>"] or null,"anchors":["<text>"] or null,"reason":"<one short sentence>"}]}
    `)
  )
}

/** What the agent replies, before each field is checked on its own, so that one bad field does not cost the rest. */
const Reply = S.fromJsonString(
  S.Struct({
    traits: S.Array(
      S.Struct({
        name: S.String,
        match: S.optionalKey(S.Unknown),
        anchors: S.optionalKey(S.Unknown),
        signals: S.optionalKey(S.Unknown),
        reason: S.optionalKey(S.NullOr(S.String))
      })
    )
  })
)

/** What the agent replied about one trait. */
type Entry = (typeof Reply.Type)["traits"][number]

/** The JSON object in what the agent printed, which may come with other text around it. */
const jsonIn = (printed: string) =>
  pipe(
    Option.all([String.indexOf("{")(printed), String.lastIndexOf("}")(printed)]),
    Option.filter(([start, end]) => start < end),
    Option.match({ onNone: () => printed, onSome: ([start, end]) => pipe(printed, String.slice(start, end + 1)) })
  )

// A match pattern is kept only when it lets through this share of the project's files that contain the trait's anchors or signals: what they find is where the trait applies, so a pattern that leaves much of it out would hide real problems.
const leastCovered = 0.6

/** Asks the agent to propose a scope for traits, a few at a time, and checks what it proposes. It is asked first for match patterns and anchors, and then for signals for the traits that are left with no anchors. A field the trait already has is kept as it is, and a field that is not valid is turned away, as are match patterns that leave out every project file, anchors and signals that no project file contains, and match patterns that leave out more than two in five of the files that contain the trait's anchors or signals. A trait the agent proposes nothing for, or a few the agent fails for, are left as they are, saying why. */
export const propose = Effect.fn("TraitScope.propose")(function* <R>(options: {
  readonly traits: ReadonlyArray<Trait>
  readonly files: Files
  /** Hands the agent its instructions, and returns what it printed. */
  readonly ask: (instructions: string) => Effect.Effect<string, ScopeAgentError, R>
  /** How many traits the agent is asked about at once. */
  readonly batchSize: number
  /** How many times the agent is asked at once. */
  readonly concurrency: number
}) {
  const paths = yield* options.files.paths
  const layout = layoutOf(paths)
  // Files are read once, when anchors or signals are first looked for in them.
  const read = new Map<string, Option.Option<Searched>>()
  const searchedAt = (path: string) => {
    const known = read.get(path)
    return known !== undefined
      ? Effect.succeed(known)
      : Effect.map(options.files.read(path), (source) => {
          const found = Option.map(source, ({ text }) => searched({ path, text }))
          read.set(path, found)
          return found
        })
  }
  /** What the agent replied about each of the traits, by name, or why it replied nothing. */
  const askAbout = (traits: ReadonlyArray<Trait>, instructionsFor: (traits: ReadonlyArray<Trait>) => string) =>
    Effect.map(
      Effect.forEach(
        Array.chunksOf(traits, options.batchSize),
        (batch) =>
          options.ask(instructionsFor(batch)).pipe(
            Effect.flatMap((printed) =>
              Effect.mapError(S.decodeEffect(Reply)(jsonIn(printed)), (cause) =>
                ScopeAgentError.make({ reason: `Its reply was not the JSON asked for: ${cause.message}` })
              )
            ),
            Effect.map((reply) =>
              Array.map(batch, (trait) => ({
                name: trait.name,
                entry: Array.findFirst(reply.traits, ({ name }) => name === trait.name),
                failure: "The agent proposed nothing for it."
              }))
            ),
            Effect.catchTag("ScopeAgentError", (error) =>
              Effect.succeed(
                Array.map(batch, (trait) => ({
                  name: trait.name,
                  entry: Option.none<Entry>(),
                  failure: error.message
                }))
              )
            )
          ),
        { concurrency: options.concurrency }
      ),
      (replies) => new Map(Array.map(Array.flatten(replies), (reply) => [reply.name, reply]))
    )
  /** The files whose text or path contains one of the anchors or signals, of those given. */
  const containing = (
    within: ReadonlyArray<string>,
    anchors: TraitAnchors | undefined,
    signals: TraitSignals | undefined,
    first: boolean
  ) => {
    const anchored = anchors === undefined ? () => false : containsAnchor(anchors)
    const signalled = signals === undefined ? () => false : containsSignal(signals)
    const contains = (path: string) =>
      Effect.map(
        searchedAt(path),
        Option.exists((found) => anchored(found.text) || signalled(found))
      )
    return first
      ? Effect.map(Effect.findFirst(within, contains), Option.toArray)
      : Effect.filter(within, contains, { concurrency: 1 })
  }

  /** The files a trait can already apply to, by the match patterns it has. */
  const withinOf = (trait: Trait) => (trait.match === undefined ? paths : Array.filter(paths, matchesFile(trait.match)))

  const firstReplies = yield* askAbout(options.traits, (traits) => instructions({ traits, layout }))
  const firstPass = yield* Effect.forEach(
    options.traits,
    Effect.fnUntraced(function* (trait) {
      const problems: Array<string> = []
      const reply = firstReplies.get(trait.name)
      const entry = reply === undefined ? Option.none<Entry>() : reply.entry
      if (Option.isNone(entry)) {
        problems.push(reply === undefined ? "The agent proposed nothing for it." : reply.failure)
      }
      const proposedMatch = Option.flatMap(entry, (found) =>
        trait.match === undefined ? decodedField(problems, "match", TraitMatch, found.match) : Option.none()
      )
      const letThrough = Option.match(proposedMatch, {
        onNone: () => paths,
        onSome: (match) => Array.filter(paths, matchesFile(match))
      })
      // Patterns that leave out every file are most likely made up, and would keep the trait from ever being checked.
      const match = Array.isReadonlyArrayNonEmpty(letThrough) ? proposedMatch : Option.none()
      if (Option.isSome(proposedMatch) && Option.isNone(match)) {
        problems.push(`The proposed match ${JSON.stringify(proposedMatch.value)} lets through no project file.`)
      }
      const proposedAnchors = Option.flatMap(entry, (found) =>
        trait.anchors === undefined && trait.signals === undefined
          ? decodedField(problems, "anchors", TraitAnchors, found.anchors)
          : Option.none()
      )
      // Anchors that no file contains would likewise keep the trait from ever being checked.
      const anchors = yield* keptIfFound(proposedAnchors, (value) =>
        containing(withinOf(trait), value, undefined, true)
      )
      if (Option.isSome(proposedAnchors) && Option.isNone(anchors)) {
        problems.push(`No project file contains any of the proposed anchors ${JSON.stringify(proposedAnchors.value)}.`)
      }
      return { trait, entry, problems, match, anchors }
    }),
    { concurrency: 1 }
  )

  // Traits that are left with no anchors are asked about again, for signals: words that code about them uses.
  const unanchored = Array.filter(
    firstPass,
    ({ anchors, trait }) => trait.anchors === undefined && trait.signals === undefined && Option.isNone(anchors)
  )
  const secondReplies = Array.isReadonlyArrayNonEmpty(unanchored)
    ? yield* askAbout(
        Array.map(unanchored, ({ trait }) => trait),
        (traits) => signalsInstructions({ traits, layout })
      )
    : new Map<string, { readonly entry: Option.Option<Entry>; readonly failure: string }>()

  return yield* Effect.forEach(
    firstPass,
    Effect.fnUntraced(function* ({ anchors, entry, match: proposedMatch, problems, trait }) {
      const signalsReply = secondReplies.get(trait.name)
      const proposedSignals =
        signalsReply === undefined
          ? Option.none()
          : Option.flatMap(signalsReply.entry, (found) =>
              decodedField(problems, "signals", TraitSignals, found.signals)
            )
      const signals = yield* keptIfFound(proposedSignals, (value) =>
        containing(withinOf(trait), undefined, value, true)
      )
      if (Option.isSome(proposedSignals) && Option.isNone(signals)) {
        problems.push(`No project file contains any of the proposed signals ${JSON.stringify(proposedSignals.value)}.`)
      }
      // The files that the trait's anchors or signals find are where it applies, which its match patterns should cover.
      const evidence = Option.isNone(proposedMatch)
        ? []
        : yield* containing(
            paths,
            trait.anchors ?? Option.getOrUndefined(anchors),
            trait.signals ?? Option.getOrUndefined(signals),
            false
          )
      const covered = Option.match(proposedMatch, {
        onNone: () => 0,
        onSome: (patterns) => Array.filter(evidence, matchesFile(patterns)).length
      })
      const match =
        Array.isReadonlyArrayNonEmpty(evidence) && covered < evidence.length * leastCovered
          ? Option.none()
          : proposedMatch
      if (Option.isSome(proposedMatch) && Option.isNone(match)) {
        problems.push(
          `The proposed match ${JSON.stringify(proposedMatch.value)} lets through only ${formatCount(covered)} of the ${formatCount(evidence.length)} files that contain its anchors or signals.`
        )
      }
      const finalMatch = trait.match ?? Option.getOrUndefined(match)
      const reasons = Array.getSomes([
        Option.flatMap(entry, ({ reason }) => Option.fromNullishOr(reason)),
        Option.flatMap(Option.fromNullishOr(signalsReply), ({ entry: found }) =>
          Option.flatMap(found, ({ reason }) => Option.fromNullishOr(reason))
        )
      ])
      return {
        name: trait.name,
        ...Option.match(match, { onNone: () => ({}), onSome: (value) => ({ match: value }) }),
        ...Option.match(anchors, { onNone: () => ({}), onSome: (value) => ({ anchors: value }) }),
        ...Option.match(signals, { onNone: () => ({}), onSome: (value) => ({ signals: value }) }),
        ...(Array.isReadonlyArrayNonEmpty(reasons) ? { reason: Array.join(reasons, " ") } : {}),
        problems,
        files: {
          matched: finalMatch === undefined ? paths.length : Array.filter(paths, matchesFile(finalMatch)).length,
          of: paths.length
        }
      } satisfies ScopeProposal
    }),
    { concurrency: 1 }
  )
})

/** What was proposed, kept only when the files it is looked for in hold some of it. */
const keptIfFound = <A, E, R>(
  proposed: Option.Option<A>,
  lookFor: (value: A) => Effect.Effect<ReadonlyArray<string>, E, R>
): Effect.Effect<Option.Option<A>, E, R> =>
  Option.match(proposed, {
    onNone: () => Effect.succeedNone,
    onSome: (value) =>
      Effect.map(lookFor(value), (found) => (Array.isReadonlyArrayNonEmpty(found) ? Option.some(value) : Option.none()))
  })

/** A field the agent proposed, decoded, or none, saying why when it is not valid. */
const decodedField = <A, I>(
  problems: Array<string>,
  field: string,
  schema: S.Codec<A, I>,
  value: unknown
): Option.Option<A> => {
  if (value === undefined || value === null) {
    return Option.none()
  }
  const result = S.decodeUnknownOption(schema)(value)
  if (Option.isNone(result)) {
    problems.push(`The proposed ${field} ${JSON.stringify(value)} is not valid.`)
  }
  return result
}

/** The trait with what was proposed for it, in the fields it did not have. */
export const applyTo: {
  (proposal: ScopeProposal): (trait: Trait) => Trait
  (trait: Trait, proposal: ScopeProposal): Trait
} = Function.dual(2, (trait: Trait, proposal: ScopeProposal): Trait => ({
  ...trait,
  ...(trait.match === undefined && proposal.match !== undefined ? { match: proposal.match } : {}),
  ...(trait.anchors === undefined && proposal.anchors !== undefined ? { anchors: proposal.anchors } : {}),
  ...(trait.signals === undefined && proposal.signals !== undefined ? { signals: proposal.signals } : {})
}))

/** Whether anything was proposed for the trait. */
export const proposesAny = (proposal: ScopeProposal) =>
  proposal.match !== undefined || proposal.anchors !== undefined || proposal.signals !== undefined

/** What was proposed for each trait, as lines a person can review: the fields that would be added, how many files the trait would still be checked against, and anything turned away. */
export const format = (proposals: ReadonlyArray<ScopeProposal>): string => {
  const lines = Array.flatMap(proposals, (proposal) => [
    `${proposal.name}${proposesAny(proposal) ? "" : " (left as it is)"}`,
    ...(proposal.match === undefined ? [] : [`+ match: ${JSON.stringify(proposal.match)}`]),
    ...(proposal.anchors === undefined ? [] : [`+ anchors: ${JSON.stringify(proposal.anchors)}`]),
    ...(proposal.signals === undefined ? [] : [`+ signals: ${JSON.stringify(proposal.signals)}`]),
    ...(proposal.match === undefined
      ? []
      : [`  files: ${formatCount(proposal.files.matched)} of ${formatCount(proposal.files.of)}`]),
    ...(proposal.reason === undefined ? [] : [`  why: ${proposal.reason}`]),
    ...Array.map(proposal.problems, (problem) => `  ! ${problem}`),
    ""
  ])
  const scoped = Array.filter(proposals, proposesAny).length
  return Array.join([...lines, `${scoped} of ${proposals.length} trait(s) would be narrowed.`], "\n")
}
