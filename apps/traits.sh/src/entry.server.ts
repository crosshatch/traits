/// <reference types="effect/ui/html/HtmlServerViteDocument" />
import * as Array from "effect/Array"
import * as HtmlServerHttp from "effect/ui/html/HtmlServerHttp"
import { document } from "virtual:effect/ui/document"

import { App } from "./App.ts"
import { docs } from "./docs/Docs.ts"
import { SiteRoute } from "./routes.ts"

// Every route renders App, which shows the route's page.
export default HtmlServerHttp.layerHttp(App, { routes: SiteRoute, document })

export const prerender = ["/", "/docs", ...Array.map(docs, (doc) => `/docs/${doc.slug}`)]
