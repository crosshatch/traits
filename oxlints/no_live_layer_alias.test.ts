import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noLiveLayerAlias } from "./no_live_layer_alias.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (name: string, live: string) => ({ messageId: "alias", data: { name, live } })

tester.run("no-live-layer-alias", noLiveLayerAlias, {
  valid: [
    "class Clock { static layer = live; static Test = Layer.succeed(Clock, fake); }",
    "class Clock { static Test = this.layer.pipe(Layer.provide(fakeTime)); }"
  ],
  invalid: [
    { code: "class Clock { static layer = live; static Test = this.layer; }", errors: [error("Test", "this.layer")] },
    { code: "class Clock { static Mock = () => Clock.Live; }", errors: [error("Mock", "Clock.Live")] }
  ]
})
