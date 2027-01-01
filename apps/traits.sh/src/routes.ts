import * as S from "effect/Schema"
import * as Route from "effect/ui/Route"

// The site's routes. Build links with `SiteRoute.<Page>.href(...)`, never by
// hand. Pages import this file to print links, and App imports the pages.
export const SiteRoute = Route.union({
  Landing: Route.make("/"),
  DocsIndex: Route.make("/docs"),
  Doc: Route.make("/docs/:slug", { params: { slug: S.String } }),
  OgCard: Route.make("/og"),
  NotFound: Route.make("/*")
})
