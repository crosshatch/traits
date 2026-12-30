import { flow } from "effect/Function"
import * as String from "effect/String"

/** Text as lowercase words joined by hyphens, with everything but letters of the Latin alphabet and digits left out. */
export const slug = flow(String.toLowerCase, String.replace(/[^a-z0-9]+/gu, "-"), String.replace(/^-|-$/gu, ""))
