/// <reference types="effect/ui/html/HtmlServerViteDocument" />
import * as Array from "effect/Array"
import * as HtmlServerHttp from "effect/ui/html/HtmlServerHttp"
import { document } from "virtual:effect/ui/document"

import { App } from "./App.ts"
import { docs } from "./docs/Docs.ts"
import { SiteRoute } from "./routes.ts"

// Every route renders App, which shows the route's page.
export default HtmlServerHttp.layerHttp(App, { routes: SiteRoute, document })

// `/404` matches no page, so it renders NotFound to the 404.html that
// alchemy.run.ts serves for every unknown address.
export const prerender = ["/", "/docs", "/404", ...Array.map(docs, (doc) => `/docs/${doc.slug}`)]
