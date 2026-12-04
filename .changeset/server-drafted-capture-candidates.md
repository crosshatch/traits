---
"traits": minor
---

Make trait capture less dependent on the agent remembering it. `check_traits`
now requires `userMessages`, the user's messages from the task, and returns
`captureCandidates`: draft traits for reusable guidance found in those messages,
including preferences stated as edit requests. A candidate that refines a stored
trait names it in `existingTrait`. The returned instructions tell the agent to
call `derive_trait` for each candidate. Drafts are cached per message list and
store version. If drafting fails, the check still returns its findings and asks
the agent to review the messages itself.

The server instructions and the skill now begin with a short required workflow:
call `check_traits` with the task's messages before any other tool call, check
edited files after editing, then call `derive_trait` for each candidate before
the final response. The first call is asked for at the start of the task rather
than after the edit, because agents sometimes reply as soon as an edit is done
without making another tool call.

`derive_trait` no longer fails with `TraitAlreadyExistsError` when a proposal
reuses a stored trait's name and the comparison judges it a distinct rule. The
proposal is now offered as an update to that trait.
