/** Exact matches against signed GitHub claims. An empty allowlist permits no jobs. */
export type Authorization = {
  readonly events?: ReadonlyArray<string>
  readonly repositoryIds?: ReadonlyArray<string>
  readonly refs?: ReadonlyArray<string>
  readonly workflowRefs?: ReadonlyArray<string>
  readonly environments?: ReadonlyArray<string>
  readonly jobWorkflowRefs?: ReadonlyArray<string>
  readonly jobWorkflowShas?: ReadonlyArray<string>
}

export const defaultEvents = ["push", "workflow_dispatch", "schedule", "merge_group"] as const

const matches = (allowed: ReadonlyArray<string> | undefined, claim: unknown) =>
  allowed === undefined || (typeof claim === "string" && allowed.includes(claim))

export const allows = (policy: Authorization, claims: Readonly<Record<string, unknown>>) =>
  matches(policy.events ?? defaultEvents, claims.event_name) &&
  matches(policy.repositoryIds, claims.repository_id) &&
  matches(policy.refs, claims.ref) &&
  matches(policy.workflowRefs, claims.workflow_ref) &&
  matches(policy.environments, claims.environment) &&
  matches(policy.jobWorkflowRefs, claims.job_workflow_ref) &&
  matches(policy.jobWorkflowShas, claims.job_workflow_sha)
