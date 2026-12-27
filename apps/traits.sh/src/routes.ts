import { Schema as S } from "effect"
import { Route } from "effect/ui"

// The site's routes. Build links with `SiteRoute.<Page>.href(...)`, never by
// hand. Pages import this file to print links, and App imports the pages.
export const SiteRoute = Route.union({
  Landing: Route.make("/"),
  DocsIndex: Route.make("/docs"),
  Doc: Route.make("/docs/:slug", { params: { slug: S.String } }),
  NotFound: Route.make("/*")
})
