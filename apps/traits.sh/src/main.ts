import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as S from "effect/Schema"
import * as BrowserRouter from "effect/ui/html/BrowserRouter"
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate"
import * as Router from "effect/ui/Router"

import { App } from "./App.ts"
import { SiteRoute } from "./routes.ts"

// Adopts the DOM, Model and state that src/entry.server.ts rendered. The
// route comes from the URL, the one the server rendered, and the Router
// follows links between pages without reloading.
pipe(
  document.getElementById("state")!.textContent,
  S.decodeEffect(S.fromJsonString(S.JsonObject)),
  Effect.map((state) => HtmlHydrate.hydrate(App, Router.props(SiteRoute), document.getElementById("root")!, state)),
  Layer.unwrap,
  Layer.provide(BrowserRouter.layer({ routes: SiteRoute })),
  Layer.launch,
  Effect.runFork
)
