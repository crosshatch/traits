export const triggers =
  'a correction; a stated or implied preference, including one given in passing within a task request ("we should…", "prefer…", "don\'t…", "instead of…"); an answer to the agent\'s question that sets a general policy; rejecting, reverting, or rewriting the agent\'s output; a repeated correction; review feedback; or a request to remember a convention. This applies in any domain, not only code'

export const generalization =
  "Generalize each proposal beyond the exchange it came from: the subject describes the recurring class of situations, and the assertion states the underlying principle. Keep task-specific names, files, values, and one-off decisions out of both unless they are inherently the rule's scope; use them as examples in the body. Do not broaden beyond what the feedback supports"

export const reminder = `Before the final response, review every user message in the task for reusable guidance not yet captured: ${triggers}. Call derive_trait once per independent rule. ${generalization}.`
