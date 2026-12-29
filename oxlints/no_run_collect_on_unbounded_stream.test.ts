import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noRunCollectOnUnboundedStream } from "./no_run_collect_on_unbounded_stream.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "unbounded" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-run-collect-on-unbounded-stream",
  noRunCollectOnUnboundedStream,
  {
    valid: [
      'import { Stream } from "effect"; Stream.fromQueue(queue).pipe(Stream.take(5), Stream.runCollect);',
      'import { Stream } from "effect"; Stream.runCollect(Stream.fromQueue(queue).pipe(Stream.take(5)));',
      'import { Stream } from "effect"; Stream.fromIterable(xs).pipe(Stream.runCollect);',
      'import { Stream } from "effect"; Stream.fromQueue(queue).pipe(Stream.runForEach(log));'
    ],
    invalid: [
      { code: 'import { Stream } from "effect"; Stream.fromQueue(queue).pipe(Stream.runCollect);', errors: [error] },
      {
        code: 'import { Stream } from "effect"; Stream.runCollect(Stream.fromPubSub(hub).pipe(Stream.map(f)));',
        errors: [error]
      }
    ]
  }
)
