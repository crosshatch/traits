import * as S from "effect/Schema"
import * as Head from "effect/ui/Head"
import * as Html from "effect/ui/html/Html"
import * as HtmlHead from "effect/ui/html/HtmlHead"
import * as Router from "effect/ui/Router"
import * as UiSchema from "effect/ui/UiSchema"

import { Footer } from "./components/Footer.ts"
import { DocPage } from "./pages/docs/DocPage.ts"
import { DocsIndex } from "./pages/docs/DocsIndex.ts"
import { Landing } from "./pages/Landing.ts"
import { NotFound } from "./pages/NotFound.ts"
import { SiteRoute } from "./routes.ts"

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: SiteRoute }
})

/**
 * The root: holds the route and shows its page. The first route arrives as
 * props and each later one as a message, from the Router.
 */
export const App = Html.component({
  name: "App",
  props: S.Struct({ route: SiteRoute }),
  model: S.Struct({ route: SiteRoute }),
  message: AppMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route })
  },
  subscriptions: ($) => [Router.subscription(SiteRoute, $.model.route, (route) => AppMessage.ChangedRoute({ route }))],
  head: () => [
    Head.titleTemplate((title) =>
      title === "Traits" ? "Traits — Fix the pattern, not the instance" : `${title} · Traits`
    ),
    HtmlHead.lang("en")
  ],
  view: (h, model) =>
    h.div(
      SiteRoute.match(model.route, {
        Landing: (route) => [Landing(h, { key: SiteRoute.printPath(route) }), Footer(h, { inDocs: false })],
        DocsIndex: (route) => DocsIndex(h, { key: SiteRoute.printPath(route) }),
        Doc: (route) => DocPage(h, { key: SiteRoute.printPath(route), props: { slug: route.params.slug } }),
        NotFound: (route) => [NotFound(h, { key: SiteRoute.printPath(route) }), Footer(h, { inDocs: false })]
      })
    )
})
