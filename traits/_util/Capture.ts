export const triggers =
  'a correction; a stated or implied preference, including one given in passing within a task request ("we should…", "prefer…", "don\'t…", "instead of…", "X should be Y"); an answer to the agent\'s question that sets a general policy; rejecting, reverting, or rewriting the agent\'s output; a repeated correction; review feedback; or a request to remember a convention. This applies in any domain, not only code'

export const generalization =
  "Generalize each proposal beyond the exchange it came from: the subject describes the recurring class of situations, and the assertion states the underlying principle. Keep task-specific names, files, values, and one-off decisions out of both unless they are inherently the rule's scope; use them as examples in the body. Do not broaden beyond what the feedback supports"

export const reminder = `Before the final response, review every user message in the task for reusable guidance not yet captured: ${triggers}. Call derive_trait once per independent rule. ${generalization}.`

/** Returned when a check covered no files, as the first call of a task does, so the edited files still get reviewed. */
export const uncheckedFiles =
  "No files were checked. After editing project files, call check_traits again on the changed files with the same userMessages."

/** The capture step that follows a check: drafted candidates first, then anything the extraction missed. */
export const candidateInstructions = (capture: {
  readonly candidates: ReadonlyArray<unknown>
  readonly failure?: string | undefined
}) =>
  capture.failure !== undefined
    ? `Drafting capture candidates failed, so the user messages were not reviewed for you. Show the user this diagnostic, then review the messages yourself. ${reminder}\n${capture.failure}`
    : capture.candidates.length === 0
      ? `No capture candidates were drafted from userMessages. ${reminder}`
      : `Before the final response, call derive_trait for each of the ${capture.candidates.length} captureCandidates not already captured in this task. Revise a draft first when it misreads the user, but do not skip it merely because the edit is done. When existingTrait is set, read .agents/traits/<existingTrait>.md and submit a complete replacement under that name that preserves its other requirements, scope, exceptions, and body content. Drafts are evidence, not approval: follow derive_trait's approval workflow. ${reminder}`
