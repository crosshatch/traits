import type * as Context from "effect/Context"
import * as Layer from "effect/Layer"

import type { Credentials, ModelProvider, ModelRole } from "../Provider/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Fails a model's layer with the issue that names the credentials its provider lacks. */
export const requireCredentials =
  <I, S>(
    tag: Context.Key<I, S>,
    model: { readonly path: string; readonly role: ModelRole; readonly provider: ModelProvider }
  ) =>
  <R>(layer: Layer.Layer<I, Credentials.CredentialsError, R>) =>
    Layer.catchTag(layer, "CredentialsError", ({ variables }) =>
      Layer.effect(
        tag,
        PreflightError.make({ issues: [PreflightIssue.cases.CredentialsMissing.make({ ...model, variables })] })
      )
    )
