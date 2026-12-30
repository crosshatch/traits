import * as Context from "effect/Context"

import type { PreflightIssue } from "./PreflightIssue.ts"

/** What the check that let Traits run found that the user should still know about. */
export class Warnings extends Context.Service<Warnings, ReadonlyArray<PreflightIssue>>()("traits/Preflight/Warnings") {}
