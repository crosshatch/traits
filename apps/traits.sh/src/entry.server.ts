/// <reference types="effect/ui/html/HtmlServerViteDocument" />
import { Array } from "effect"
import { layerHttp } from "effect/ui/html/HtmlServerHttp"
import { document } from "virtual:effect/ui/document"

import { App } from "./App.ts"
import { docs } from "./docs/Docs.ts"
import { SiteRoute } from "./routes.ts"

// Every route renders App, which shows the route's page.
export default layerHttp(App, { routes: SiteRoute, document })

export const prerender = ["/", "/docs", ...Array.map(docs, (doc) => `/docs/${doc.slug}`)]
