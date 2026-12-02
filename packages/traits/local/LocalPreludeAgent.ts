import { Array, Duration, Effect, FileSystem, Layer, Option, Path, pipe, Record, Schema as S, String } from "effect"

import { defaultPreludeAgent, type TraitPreludeAgent } from "../Trait/TraitPreludeAgent.ts"
import * as Prelude from "../TraitRun/Prelude.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { LocalPaths } from "./LocalPaths.ts"
import * as LocalPrices from "./LocalPrices.ts"
import type { ModelPrice, PreludeAgentConfiguration } from "./TraitsConfig/PreludeAgentConfiguration.ts"
import type { TraitsConfig } from "./TraitsConfig/TraitsConfig.ts"

// Enough of what a failed agent printed to say why, without flooding the report.
const reasonLength = 2_000

/** How long an agent stopped for running past its time has to exit, with every process it started, before they are killed. */
const forceKillAfter = Duration.seconds(1)

/** A count of tokens. */
const Tokens = S.Int.check(S.isGreaterThanOrEqualTo(0))

/** The result claude -p prints: on its own with --output-format json, or last among the messages it prints with --verbose or --output-format stream-json. It holds what was found under result, the cost in US dollars under total_cost_usd, the tokens used under usage, and whether the task failed under is_error and subtype; a failure, such as an API error, is printed here rather than to standard error. */
const ClaudeResult = S.Struct({
  type: S.Literal("result"),
  subtype: S.String,
  is_error: S.Boolean,
  result: S.String.pipe(S.optionalKey),
  total_cost_usd: S.Finite.check(S.isGreaterThanOrEqualTo(0)).pipe(S.optionalKey),
  usage: S.Struct({
    input_tokens: Tokens,
    cache_read_input_tokens: Tokens,
    cache_creation_input_tokens: Tokens,
    output_tokens: Tokens
  }).pipe(S.optionalKey)
})

/** The event codex exec --json prints when its turn is done, with the tokens it used: those read, of which some were cached, and those written, with those spent reasoning. */
const CodexTurnCompleted = S.Struct({
  type: S.Literal("turn.completed"),
  usage: S.Struct({
    input_tokens: Tokens,
    cached_input_tokens: Tokens,
    cache_write_input_tokens: Tokens.pipe(S.withDecodingDefaultKey(Effect.succeed(0))),
    output_tokens: Tokens
  })
})

/** The events codex exec --json prints when its turn fails, or when something else goes wrong, with why. */
const CodexFailure = S.Union([
  S.Struct({ type: S.Literal("turn.failed"), error: S.Struct({ message: S.String }) }),
  S.Struct({ type: S.Literal("error"), message: S.String })
])

/** Text holding one JSON value. */
const Json = S.fromJsonString(S.Unknown)

/** The JSON values an agent printed: one value, the elements of an array, or one on each line. */
const printedValues = (printed: string): ReadonlyArray<unknown> =>
  Option.match(S.decodeOption(Json)(printed), {
    onSome: (value) => (Array.isArray(value) ? value : [value]),
    onNone: () =>
      pipe(
        printed,
        String.split("\n"),
        Array.map((line) => S.decodeOption(Json)(line)),
        Array.getSomes
      )
  })

/** The last of the values that is of the schema, decoded. */
const lastOf =
  <A, I>(schema: S.Codec<A, I>) =>
  (values: ReadonlyArray<unknown>) =>
    pipe(
      values,
      Array.map((value) => S.decodeUnknownOption(schema)(value)),
      Array.getSomes,
      Array.last
    )

/** What tokens cost at a model's price, in US dollars. */
const dollarsOf = (price: ModelPrice, tokens: Prelude.PreludeTokens) =>
  (tokens.input * price.input +
    tokens.cacheRead * (price.cacheRead ?? price.input) +
    tokens.cacheWrite * (price.cacheWrite ?? price.input) +
    tokens.output * price.output) /
  1_000_000

/** An agent that carries out each task by running the configured command from the workspace root, with the task's instructions on its standard input. A command agent's reply is what it prints, unless it prints a result as claude -p --output-format json does, from which what it found, what it cost, and the tokens it used are read. A codex agent's reply is the last message codex exec writes, with the tokens its turn.completed event reports. A task's cost is the one the agent reports, unless the configuration prices its model, or the agent reports none: then it is priced from the tokens the task used, at the configured price or LiteLLM's. A command that fails or reports an error, finds nothing, or runs past its time leaves the trait not assessed; one that runs past its time is stopped with every process it started. */
const agentOf = Effect.fnUntraced(function* (
  configuration: PreludeAgentConfiguration,
  prices: Effect.Success<typeof LocalPrices.make>
) {
  const paths = yield* LocalPaths
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const services = yield* Effect.context<Effect.Services<ReturnType<typeof runProcess>>>()
  const fail = (task: Prelude.PreludeTask, reason: string) =>
    Prelude.PreludeError.make({ traitName: task.trait.name, reason: pipe(reason, String.slice(0, reasonLength)) })

  const run = (task: Prelude.PreludeTask, args: ReadonlyArray<string>) =>
    runProcess({
      command: configuration.command,
      args,
      cwd: paths.root,
      stdin: Prelude.instructions(task),
      forceKillAfter
    }).pipe(
      Effect.provideContext(services),
      Effect.mapError((error) => fail(task, error.message)),
      Effect.timeoutOrElse({
        duration: Duration.seconds(configuration.timeoutSeconds),
        orElse: () => Effect.fail(fail(task, `The agent took longer than ${configuration.timeoutSeconds} seconds.`))
      })
    )

  const replyOfCommand = Effect.fnUntraced(function* (task: Prelude.PreludeTask) {
    const { exitCode, stderr, stdout } = yield* run(task, configuration.args)
    const printed = String.trim(stdout)
    const result = lastOf(ClaudeResult)(printedValues(printed))
    // A result that reports an error says why better than the exit code or standard error.
    if (Option.isSome(result) && (result.value.is_error || result.value.subtype !== "success")) {
      const { result: reported, subtype } = result.value
      const why = (reported === undefined ? String.empty : String.trim(reported)) || String.trim(stderr)
      return yield* fail(task, `The agent reported an error (${subtype})${String.isEmpty(why) ? "." : `: ${why}`}`)
    }
    if (exitCode !== 0) {
      return yield* fail(task, `The agent exited with ${exitCode}: ${String.trim(stderr) || printed}`)
    }
    return Option.match(result, {
      onNone: (): Prelude.PreludeReply => ({ found: printed }),
      onSome: ({ result: found, total_cost_usd: cost, usage }): Prelude.PreludeReply => ({
        found: found === undefined ? String.empty : String.trim(found),
        cost: cost === undefined ? undefined : { dollars: cost, basis: "reported" },
        tokens:
          usage === undefined
            ? undefined
            : {
                input: usage.input_tokens,
                cacheRead: usage.cache_read_input_tokens,
                cacheWrite: usage.cache_creation_input_tokens,
                output: usage.output_tokens
              }
      })
    })
  })

  const replyOfCodex = Effect.fnUntraced(function* (task: Prelude.PreludeTask) {
    const directory = yield* fs.makeTempDirectoryScoped().pipe(Effect.mapError((error) => fail(task, error.message)))
    const lastMessage = path.join(directory, "last-message.txt")
    const { exitCode, stderr, stdout } = yield* run(task, [
      ...configuration.args,
      "--json",
      "--output-last-message",
      lastMessage,
      "-"
    ])
    const events = printedValues(stdout)
    const completed = lastOf(CodexTurnCompleted)(events)
    if (exitCode !== 0 || Option.isNone(completed)) {
      const why = Option.match(lastOf(CodexFailure)(events), {
        onSome: (failure) => (failure.type === "error" ? failure.message : failure.error.message),
        onNone: () => String.trim(stderr)
      })
      return yield* fail(
        task,
        exitCode !== 0 ? `The agent exited with ${exitCode}: ${why}` : `The agent did not finish its turn: ${why}`
      )
    }
    const found = yield* fs
      .readFileString(lastMessage)
      .pipe(Effect.mapError(() => fail(task, "The agent wrote no last message.")))
    const { usage } = completed.value
    const reply: Prelude.PreludeReply = {
      found: String.trim(found),
      tokens: {
        // Codex counts the cached tokens among those read.
        input: usage.input_tokens - usage.cached_input_tokens,
        cacheRead: usage.cached_input_tokens,
        cacheWrite: usage.cache_write_input_tokens,
        output: usage.output_tokens
      }
    }
    return reply
  }, Effect.scoped)

  /** The reply with its cost priced from its tokens when the configuration prices the model, or the agent reports no cost and LiteLLM's table lists the model; as it is otherwise. */
  const priced = Effect.fnUntraced(function* (reply: Prelude.PreludeReply) {
    const { model } = configuration
    const { tokens } = reply
    if (model === undefined || tokens === undefined) {
      return reply
    }
    const configured = Record.get(configuration.prices, model)
    if (Option.isNone(configured) && reply.cost !== undefined) {
      return reply
    }
    const price = Option.isSome(configured) ? configured : yield* prices.priceOf(model)
    return Option.match(price, {
      onNone: () => reply,
      onSome: (price): Prelude.PreludeReply => ({
        ...reply,
        cost: { dollars: dollarsOf(price, tokens), basis: "priced" }
      })
    })
  })

  return {
    carryOut: (task) =>
      (configuration.kind === "codex" ? replyOfCodex(task) : replyOfCommand(task)).pipe(
        Effect.filterOrFail(
          ({ found }) => !String.isEmpty(found),
          () => fail(task, "The agent found nothing to report.")
        ),
        Effect.flatMap(priced),
        Effect.tap(({ found, tokens }) =>
          Effect.logDebug(
            `Prelude of ${task.trait.name} for ${task.file} found${tokens === undefined ? "" : `, with ${tokens.input} tokens read, ${tokens.cacheRead} read from the cache, ${tokens.cacheWrite} written to it, and ${tokens.output} written`}:\n${found}`
          )
        )
      )
  } satisfies Prelude.PreludeAgentService
})

/** Carries out each task with the agent of the name it gives, from those configured, which share the prices they are priced at. A task for an agent that is not configured is turned away and its trait left not assessed, with why. */
export const make = Effect.fnUntraced(function* (
  configurations: Readonly<Record<TraitPreludeAgent, PreludeAgentConfiguration>>
) {
  const prices = yield* LocalPrices.make
  const byName = yield* Effect.all(
    Record.map(configurations, (configuration) => agentOf(configuration, prices)),
    { concurrency: 1 }
  )
  return {
    carryOut: (task) =>
      Option.match(Record.get(byName, task.agent), {
        onSome: (agent) => agent.carryOut(task),
        onNone: () =>
          Effect.fail(
            Prelude.PreludeError.make({
              traitName: task.trait.name,
              reason:
                task.agent === defaultPreludeAgent
                  ? "No agent is available to carry out preludes. Configure one under prelude in traits/config.json."
                  : `No agent named ${task.agent} is configured. Configure it under preludeAgents in traits/config.json, or name another under preludeAgent in the trait.`
            })
          )
      })
  } satisfies Prelude.PreludeAgentService
})

/** Carries out preludes with the agents traits/config.json configures: the one under prelude for a trait that names none, and those under preludeAgents for a trait that names one. */
export const layer = (config: Pick<TraitsConfig, "prelude" | "preludeAgents">) =>
  Layer.effect(
    Prelude.PreludeAgent,
    make({
      ...config.preludeAgents,
      ...(config.prelude === undefined ? {} : { [defaultPreludeAgent]: config.prelude })
    })
  )
