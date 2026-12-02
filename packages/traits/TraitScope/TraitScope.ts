import { Array, Effect, Function, Number, Option, Order, pipe, Predicate, Record, Schema as S, String } from "effect"

import type { Trait } from "../Trait/Trait.ts"
import { containsAnchor, TraitAnchors } from "../Trait/TraitAnchors.ts"
import { matchesFile, TraitMatch } from "../Trait/TraitMatch.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import type { Files } from "../TraitRun/TraitRun.ts"

/** What an agent proposed to narrow a trait to, for a person to review before it is written: match patterns and anchors, each only where the trait had none. A field left out was not proposed, or was turned away for the reason given. */
export interface ScopeProposal {
  readonly name: TraitName
  readonly match?: TraitMatch | undefined
  readonly anchors?: TraitAnchors | undefined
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

/** The fields an agent is asked to propose for a trait: those it does not have yet. */
const missingOf = (trait: Trait) => [
  ...(trait.match === undefined ? ["match"] : []),
  ...(trait.anchors === undefined ? ["anchors"] : [])
]

/** Whether a trait could be narrowed further: it has an assertion to check, and no match patterns or no anchors yet. */
export const isUnscoped = (trait: Trait) =>
  trait.assertion !== undefined && Array.isReadonlyArrayNonEmpty(missingOf(trait))

/** The instructions an agent is given to propose a scope for some traits, with how the project is laid out. */
export const instructions = (options: { readonly traits: ReadonlyArray<Trait>; readonly layout: string }): string => {
  const traits = Array.map(options.traits, (trait) => ({
    name: trait.name,
    subject: trait.subject,
    assertion: trait.assertion,
    purpose: trait.purpose,
    ...(trait.match === undefined ? {} : { match: trait.match }),
    ...(trait.anchors === undefined ? {} : { anchors: trait.anchors }),
    checkedAgainst: trait.prelude === undefined ? "each piece of a file" : "whole files",
    ...(trait.body === undefined ? {} : { body: pipe(trait.body, String.slice(0, bodyLength)) }),
    propose: missingOf(trait)
  }))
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
        reason: S.optionalKey(S.NullOr(S.String))
      })
    )
  })
)

/** The JSON object in what the agent printed, which may come with other text around it. */
const jsonIn = (printed: string) =>
  pipe(
    Option.all([String.indexOf("{")(printed), String.lastIndexOf("}")(printed)]),
    Option.filter(([start, end]) => start < end),
    Option.match({ onNone: () => printed, onSome: ([start, end]) => pipe(printed, String.slice(start, end + 1)) })
  )

/** Asks the agent to propose a scope for traits, a few at a time, and checks what it proposes: a field the trait already has is kept as it is, a field that is not valid is turned away, as are match patterns that leave out every project file and anchors that no file they let through contains. A trait the agent proposes nothing for, or a few the agent fails for, are left as they are, saying why. */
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
  // Files are read once, and only as far as finding one that holds an anchor, so a real anchor is usually found early.
  const texts = new Map<string, Option.Option<string>>()
  const textOf = (path: string) => {
    const known = texts.get(path)
    return known !== undefined
      ? Effect.succeed(known)
      : Effect.map(options.files.read(path), (source) => {
          const text = Option.map(source, ({ text }) => text)
          texts.set(path, text)
          return text
        })
  }
  const replies = yield* Effect.forEach(
    Array.chunksOf(options.traits, options.batchSize),
    (batch) =>
      options.ask(instructions({ traits: batch, layout })).pipe(
        Effect.flatMap((printed) =>
          Effect.mapError(S.decodeEffect(Reply)(jsonIn(printed)), (cause) =>
            ScopeAgentError.make({ reason: `Its reply was not the JSON asked for: ${cause.message}` })
          )
        ),
        Effect.map((reply) => ({ batch, reply: Option.some(reply), failure: "" })),
        Effect.catchTag("ScopeAgentError", (error) =>
          Effect.succeed({ batch, reply: Option.none(), failure: error.message })
        )
      ),
    { concurrency: options.concurrency }
  )
  return yield* Effect.forEach(
    Array.flatMap(replies, ({ batch, failure, reply }) => Array.map(batch, (trait) => ({ trait, failure, reply }))),
    Effect.fnUntraced(function* ({ failure, reply, trait }) {
      const everyFile = { matched: paths.length, of: paths.length }
      if (Option.isNone(reply)) {
        return { name: trait.name, problems: [failure], files: everyFile } satisfies ScopeProposal
      }
      const entry = Array.findFirst(reply.value.traits, ({ name }) => name === trait.name)
      if (Option.isNone(entry)) {
        return {
          name: trait.name,
          problems: ["The agent proposed nothing for it."],
          files: everyFile
        } satisfies ScopeProposal
      }
      const problems: Array<string> = []
      const decoded = <A>(field: string, decode: (value: unknown) => Option.Option<A>, value: unknown) => {
        if (value === undefined || value === null) {
          return undefined
        }
        const result = decode(value)
        if (Option.isNone(result)) {
          problems.push(`The proposed ${field} ${JSON.stringify(value)} is not valid.`)
        }
        return Option.getOrUndefined(result)
      }
      const proposedMatch =
        trait.match === undefined ? decoded("match", S.decodeUnknownOption(TraitMatch), entry.value.match) : undefined
      const letThrough = proposedMatch === undefined ? paths : Array.filter(paths, matchesFile(proposedMatch))
      // Patterns that leave out every file are most likely made up, and would keep the trait from ever being checked.
      const match = Array.isReadonlyArrayNonEmpty(letThrough) ? proposedMatch : undefined
      if (proposedMatch !== undefined && match === undefined) {
        problems.push(`The proposed match ${JSON.stringify(proposedMatch)} lets through no project file.`)
      }
      const kept =
        trait.match !== undefined
          ? Array.filter(paths, matchesFile(trait.match))
          : match === undefined
            ? paths
            : letThrough
      const proposedAnchors =
        trait.anchors === undefined
          ? decoded("anchors", S.decodeUnknownOption(TraitAnchors), entry.value.anchors)
          : undefined
      // Anchors that no file contains would likewise keep the trait from ever being checked.
      const found =
        proposedAnchors === undefined
          ? Option.none()
          : yield* Effect.findFirst(kept, (path) =>
              Effect.map(textOf(path), Option.exists(containsAnchor(proposedAnchors)))
            )
      if (proposedAnchors !== undefined && Option.isNone(found)) {
        problems.push(`No file it applies to contains any of the proposed anchors ${JSON.stringify(proposedAnchors)}.`)
      }
      return {
        name: trait.name,
        ...(match === undefined ? {} : { match }),
        ...(proposedAnchors === undefined || Option.isNone(found) ? {} : { anchors: proposedAnchors }),
        ...(Predicate.isString(entry.value.reason) ? { reason: entry.value.reason } : {}),
        problems,
        files: { matched: kept.length, of: paths.length }
      } satisfies ScopeProposal
    }),
    { concurrency: 1 }
  )
})

/** The trait with what was proposed for it, in the fields it did not have. */
export const applyTo: {
  (proposal: ScopeProposal): (trait: Trait) => Trait
  (trait: Trait, proposal: ScopeProposal): Trait
} = Function.dual(2, (trait: Trait, proposal: ScopeProposal): Trait => ({
  ...trait,
  ...(trait.match === undefined && proposal.match !== undefined ? { match: proposal.match } : {}),
  ...(trait.anchors === undefined && proposal.anchors !== undefined ? { anchors: proposal.anchors } : {})
}))

/** Whether anything was proposed for the trait. */
export const proposesAny = (proposal: ScopeProposal) => proposal.match !== undefined || proposal.anchors !== undefined

/** What was proposed for each trait, as lines a person can review: the fields that would be added, how many files the trait would still be checked against, and anything turned away. */
export const format = (proposals: ReadonlyArray<ScopeProposal>): string => {
  const lines = Array.flatMap(proposals, (proposal) => [
    `${proposal.name}${proposesAny(proposal) ? "" : " (left as it is)"}`,
    ...(proposal.match === undefined ? [] : [`+ match: ${JSON.stringify(proposal.match)}`]),
    ...(proposal.anchors === undefined ? [] : [`+ anchors: ${JSON.stringify(proposal.anchors)}`]),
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
