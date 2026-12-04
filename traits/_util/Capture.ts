export const triggers =
  'a correction; a stated or implied preference, including one given in passing within a task request ("we should…", "prefer…", "don\'t…", "instead of…", "X should be Y"); an answer to the agent\'s question that sets a general policy; rejecting, reverting, or rewriting the agent\'s output; a repeated correction; review feedback; or a request to remember a convention. This applies in any domain, not only code'

export const generalization =
  "Generalize each proposal beyond the exchange it came from: the subject describes the recurring class of situations, and the assertion states the underlying principle. Keep task-specific names, files, values, and one-off decisions out of both unless they are inherently the rule's scope; use them as examples in the body. Do not broaden beyond what the feedback supports"

export const reminder = `Before the final response, review every user message in the task for reusable guidance not yet captured: ${triggers}. Call derive_trait once per independent rule. ${generalization}.`

const draftHandling =
  "Revise a draft first when it misreads the user. When existingTrait is set, read .agents/traits/<existingTrait>.md and submit a complete replacement under that name that preserves its other requirements, scope, exceptions, and body content. Drafts are evidence, not approval: follow derive_trait's approval workflow"

/** What a harness hook sends the agent back with when a turn ended without capturing its drafted candidates. */
export const followUp = (candidates: ReadonlyArray<unknown>) =>
  `Traits capture follow-up, sent by the Traits harness hook and not typed by the user. The turn that just ended made no derive_trait call, and the Traits server drafted ${candidates.length} capture ${candidates.length === 1 ? "candidate" : "candidates"} from the user's messages in it. Before anything else, call derive_trait for each one. Skip a candidate only when it was already saved, covered, or declined by the user earlier in this task, and say so. ${draftHandling}.\ncaptureCandidates: ${JSON.stringify(candidates)}`

/** The capture step that follows a check: drafted candidates first, then anything the extraction missed. */
export const candidateInstructions = (capture: {
  readonly candidates: ReadonlyArray<unknown>
  readonly failure?: string | undefined
}) =>
  capture.failure !== undefined
    ? `Drafting capture candidates failed, so the user messages were not reviewed for you. Show the user this diagnostic, then review the messages yourself. ${reminder}\n${capture.failure}`
    : capture.candidates.length === 0
      ? `No capture candidates were drafted from userMessages. ${reminder}`
      : `Before the final response, call derive_trait for each of the ${capture.candidates.length} captureCandidates not already captured in this task. Do not skip one merely because the edit is done. ${draftHandling}. ${reminder}`
