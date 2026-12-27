import { Effect, Layer, pipe, Schema as S } from "effect"
import { Router } from "effect/ui"
import { BrowserRouter, HtmlHydrate } from "effect/ui/html"

import { App } from "./App.ts"
import { SiteRoute } from "./routes.ts"

const State = S.fromJsonString(S.Record(S.String, S.Unknown))

// Adopts the DOM, Model and state that src/entry.server.ts rendered. The
// route comes from the URL, the one the server rendered, and the Router
// follows links between pages without reloading.
pipe(
  document.getElementById("state")!.textContent,
  S.decodeEffect(State),
  Effect.map((state) => HtmlHydrate.hydrate(App, Router.props(SiteRoute), document.getElementById("root")!, state)),
  Layer.unwrap,
  Layer.provide(BrowserRouter.layer({ routes: SiteRoute })),
  Layer.launch,
  Effect.runFork
)
