# Telemetry

Traits reports anonymous traces of its own work, so that we can tell how many
installations are active, which failures people run into and where time goes.

## What is reported

A trace of each run: the steps Traits took, as
[OpenTelemetry](https://opentelemetry.io) spans. A span holds the name of the
step, such as `Cli.Evaluate` or `Preflight.run`, when it started and ended, and
whether it failed. Beyond that, only the following leaves your machine:

| Attribute                                                               | Meaning                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `traits.install.id`                                                     | A random identifier generated on your machine, derived from nothing.                              |
| `traits.ci`                                                             | Whether the `CI` environment variable was set.                                                    |
| `traits.home`                                                           | Where your home directory was found: `environment`, `system` or `temporary`. Never the directory. |
| `traits.channel`                                                        | `release`, or the pull request or commit a preview build was made from.                           |
| `service.version`                                                       | The version of Traits.                                                                            |
| `process.runtime.name`, `process.runtime.version`                       | `node`, and the version of Node.js.                                                               |
| `os.type`, `host.arch`                                                  | The operating system and processor architecture.                                                  |
| `telemetry.sdk.name`, `telemetry.sdk.language`, `telemetry.sdk.version` | `effect`, `nodejs`, and the version of the library that sends the trace.                          |
| `exception.type`                                                        | The kind of error a step ended with, such as `PreflightError`.                                    |
| `http.request.method`, `http.response.status_code`                      | The method and status of a request Traits made. Never its address.                                |
| `gen_ai.provider.name`, `gen_ai.operation.name`                         | The model provider, and the kind of call made to it.                                              |
| `gen_ai.request.model`, `gen_ai.response.model`                         | The model asked for, and the model that answered.                                                 |
| `gen_ai.output.type`, `gen_ai.response.finish_reasons`                  | The kind of answer, and why the model stopped.                                                    |
| `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`               | How many tokens the call used.                                                                    |

Everything else is removed before a trace is sent: error messages, stack traces,
log lines, addresses of requests, and every attribute not listed above. So no
paths, file contents, traits, configuration, prompts, model output, credentials
or environment variables are reported.
[`TelemetrySerialization.ts`](https://github.com/crosshatch/traits/blob/main/packages/traits/Telemetry/TelemetrySerialization.ts)
is what decides.

Traces go to `traits.sh/otel`, a relay we run that forwards them to
[Axiom](https://axiom.co) without the address they came from.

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
