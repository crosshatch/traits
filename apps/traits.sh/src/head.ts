import * as Array from "effect/Array"
import * as Head from "effect/ui/Head"
import * as HtmlHead from "effect/ui/html/HtmlHead"

/** Where the site is served. Previews also name it as their canonical origin. */
export const origin = "https://traits.sh"

/** The tagline in the two lines it breaks into on a narrow screen, without its full stop. */
export const taglineLines = ["Resolve the pattern,", "not the instance"] as const

export const tagline = Array.join(taglineLines, " ")

/** What Traits is, in a sentence after its tagline. */
export const description = `${tagline}. Traits turns your feedback into traits your agent keeps, checks every change against, and sharpens as it goes.`

/** The document title of the page with this title. */
export const documentTitle = (title: string) => (title === "Traits" ? `Traits — ${tagline}` : `${title} · Traits`)

/**
 * The head of an indexed page: its title, description, canonical URL and
 * social card. `href` is the page's path, from `SiteRoute`. The tags every
 * page shares are in index.html.
 */
export const pageHead = ({
  title,
  description,
  href
}: {
  readonly title: string
  readonly description: string
  readonly href: string
}) => [
  Head.title(title),
  HtmlHead.meta({ name: "description", content: description }),
  HtmlHead.link({ rel: "canonical", href: `${origin}${href}` }),
  HtmlHead.meta({ property: "og:url", content: `${origin}${href}` }),
  HtmlHead.meta({ property: "og:title", content: documentTitle(title) }),
  HtmlHead.meta({ property: "og:description", content: description }),
  HtmlHead.meta({ name: "twitter:title", content: documentTitle(title) }),
  HtmlHead.meta({ name: "twitter:description", content: description })
]
