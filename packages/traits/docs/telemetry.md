---
title: Telemetry
description: What Traits reports about its own work, and how to turn it off.
section: Reference
order: 6
---

# Telemetry

Traits reports anonymous traces of its own work, so that we can tell how many
installations are active, which failures people run into and where time goes.

## What is reported

A trace of each run: the steps Traits took, as
[OpenTelemetry](https://opentelemetry.io) spans. A span holds the name of the
step, such as `Cli.Check` or `Preflight.check`, when it started and ended, and
whether it failed. The most frequent steps, such as database statements, are
left out. Beyond that, only the following leaves your machine:

| Attribute                                                                                                                                     | Meaning                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `traits.install.id`                                                                                                                           | A random identifier generated on your machine, derived from nothing.                                                            |
| `traits.ci`                                                                                                                                   | Whether Traits ran in CI, going by `CI` or a [CI service's own variable](environment.md#variables).                             |
| `traits.sandbox`                                                                                                                              | The cloud sandbox Traits ran in, when it recognizes one: `claude-code`, `e2b`, `modal` or `other`. Never its identifier.        |
| `traits.home`                                                                                                                                 | Where your home directory was found: `environment`, `system` or `temporary`. Never the directory.                               |
| `traits.channel`                                                                                                                              | `release`, `dev` when run from source, or a preview's pull request or commit.                                                   |
| `traits.project.id`                                                                                                                           | A SHA-256 digest of the address of the Git `origin` remote, when there is one. Never the address.                               |
| `service.name`                                                                                                                                | Always `traits`.                                                                                                                |
| `effect.fiber.interrupted`                                                                                                                    | Whether a step was interrupted before it finished, such as by Ctrl-C.                                                           |
| `service.version`                                                                                                                             | The version of Traits, with the commit for a preview build.                                                                     |
| `process.runtime.name`, `process.runtime.version`                                                                                             | `node`, and the version of Node.js.                                                                                             |
| `os.type`, `host.arch`                                                                                                                        | The operating system and processor architecture.                                                                                |
| `host.cpus`, `host.memory_mb`                                                                                                                 | How many processors and how much memory the machine has.                                                                        |
| `telemetry.sdk.name`, `telemetry.sdk.language`, `telemetry.sdk.version`                                                                       | `effect`, `nodejs`, and the version of the library that sends the trace.                                                        |
| `exception.type`                                                                                                                              | The kind of error a step ended with, such as `PreflightError`.                                                                  |
| `effect.error.reason`                                                                                                                         | Which case of that error it was, such as `NonZeroExit`.                                                                         |
| `exception.stacktrace`                                                                                                                        | Where in the code the error came from, as described below.                                                                      |
| `http.request.method`, `http.response.status_code`                                                                                            | The method and status of a request Traits made. Never its address.                                                              |
| `gen_ai.provider.name`, `gen_ai.operation.name`                                                                                               | The model provider, and the kind of call made to it.                                                                            |
| `gen_ai.request.model`, `gen_ai.response.model`                                                                                               | The model asked for, and the model that answered.                                                                               |
| `gen_ai.output.type`, `gen_ai.response.finish_reasons`                                                                                        | The kind of answer, and why the model stopped.                                                                                  |
| `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`                                                                                     | How many tokens the call used.                                                                                                  |
| `traits.mcp.client`                                                                                                                           | The agent that called a tool, when Traits recognizes it, such as `claude-code` or `cursor`, or `other`. Never the name it gave. |
| `traits.review`                                                                                                                               | Whether the check had the agent review suspicions.                                                                              |
| `traits.reflect.label`, `traits.reflect.derive_probability`, `traits.reflect.decision`                                                        | Model choice, probability of derivation and screening result (derive, skip or unanswered).                                      |
| `traits.suspicions.before`, `traits.suspicions.after`                                                                                         | Suspicion counts before and after a review, when available.                                                                     |
| `traits.assessments.cached`, `traits.assessments.completed`, `traits.assessments.incomplete`                                                  | File and trait pairs checked. Completed includes fully cached pairs.                                                            |
| `traits.agent.name`, `traits.agent.exit_code`                                                                                                 | Built-in preset, `custom` or `unconfigured`, and process exit code when available. Never the command.                           |
| `traits.agent.spawned`                                                                                                                        | Whether this invocation started a subprocess, even if it later failed or timed out.                                             |
| `traits.agent.timeout_ms`                                                                                                                     | Configured execution time limit in milliseconds, omitted when no limit is set.                                                  |
| `traits.dismissals.candidates`, `traits.dismissals.extracted`, `traits.dismissals.accepted`, `traits.dismissals.rejected`                     | Counts of eligible findings, proposed dismissals and their outcomes.                                                            |
| `decisions.count`, `decisions.requests`, `decisions.input_tokens`, `decisions.output_tokens`, `decisions.unpriced_requests`, `decisions.cost` | On each `Batches.send` request: decisions asked, requests, tokens, whether it was unpriced and its reported cost in USD.        |

A stack trace is reduced to where the failure happened. It keeps the kind of
each error and its system error code, such as `ENOENT`, and the functions, files
and lines it passed through in Traits itself, its dependencies and Node.js. What
an error said is removed, since a message can quote a path, a file or the output
of a command. So are the directories those packages are installed in, and any
line about other code:

```
InputResolutionError
    at Input.read (traits/bin/UpdateNotice-d7e89c70.js:9120:36)
  [cause]: PlatformError
      at Module.systemError (traits/bin/Random-37da7686.js:4177:39)
    [cause]: Error [EACCES]
```

Everything else is removed before a trace is sent: error messages, log lines,
addresses of requests, and every attribute not listed above. So no paths in your
project, file contents, traits, configuration files, prompts, generated text,
credentials or environment variables are reported. Someone who already knows the
address of a repository can compute its digest, and so tell whether an
installation reported from it.
[`TelemetrySerialization.ts`](https://github.com/crosshatch/traits/blob/main/packages/traits/Telemetry/TelemetrySerialization.ts)
is what decides, and
[`StackTrace.ts`](https://github.com/crosshatch/traits/blob/main/packages/traits/Telemetry/StackTrace.ts)
is what reduces a stack trace.

Traces go to `telemetry.traits.sh/v1/traces`, a relay we run that forwards them
to [Axiom](https://axiom.co) without the address they came from.

The first time Traits runs for your user account on a machine, it says on
standard error that it reports usage and how to turn that off.

## Turning it off

```sh
traits telemetry disable
```

This is remembered for your user account on the machine. That command reports
that telemetry was turned off, and nothing is reported after it.
`traits telemetry enable` turns it back on, and `traits telemetry status` says
which it is.

Setting `DO_NOT_TRACK=1` in the environment turns it off for that environment,
whatever has been saved.

## Seeing what is sent

With `TRAITS_TELEMETRY_DEBUG=1`, each batch of traces is printed to standard
error, exactly as it would be sent, instead of being sent.
