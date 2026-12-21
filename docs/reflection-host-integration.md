# Plan for per-message reflection in agent hosts

The goal is to detect a missed `reflect` call before an agent answers, including
when the user only asks a question. Screening can legitimately return no draft.
Measure coverage by completed screening decisions, independently of proposals.

## 1. Verify host capabilities

Start with a local test session in T3 Code with Codex. Check whether the host
can observe incoming messages and review comments, distinguish parent and child
sessions, intercept MCP requests and responses, and pause work before the first
action and final answer. Test a message arriving during a tool call and a
resumed session. Record which events carry stable message IDs and revision IDs.

Choose the first adapter based on these results. A host that can only observe
tool calls cannot detect a turn with zero calls. Keep instruction-based behavior
there and document the missing host capability. Do not infer message boundaries
from file edits, elapsed time or `evaluate` calls.

## 2. Observe before enforcing

In an opt-in adapter, keep a local ledger keyed by workspace, conversation,
message and revision. Use opaque IDs. Record state and timestamps only. Keep
message text, summaries and identifiers out of telemetry.

- Enqueue each new parent message or review comment separately. Ignore replayed
  events and agent-generated messages. A pure answer to a pending trait proposal
  is exempt. For a mixed answer, screen only the new feedback.
- Check tool visibility at delivery. Mark unavailable cases separately,
  including child sessions and inactive allowances. Never trigger funding or
  replay old messages when funding resumes.
- Associate a call with its message explicitly. Have the host bind the ID to the
  request outside the model's summary. If several messages are pending, present
  them one at a time. Keep the agent responsible for summarizing feedback and
  removing sensitive details. Never forward a transcript to the decision model.
- Initially report missed, duplicate and unresolved calls locally without
  changing control flow. Compare the ledger to a scripted conversation.

## 3. Prevent duplicate screening

Give each eligible revision one stable request key. First serialize calls for
that key in the adapter. Before enabling retries across restarts, add optional
server-side deduplication for clients that send a key. Claim the key atomically
before billing and persist the disposition before acknowledging completion. Keep
legacy MCP calls working without a key.

Treat an empty success as screened. Track an unanswered decision separately and
honor the existing no-retry rule. Route drafts through the normal agent review
and explicit adoption flow once. Do not replay dismissed proposals. If a crash
or timeout leaves billing uncertain, mark the attempt unresolved and surface it
locally. Never resend automatically. Test the crash window between provider
submission and recording the result. A local ledger alone cannot guarantee
exactly-once billing across that boundary.

## 4. Enable enforcement behind a host setting

Before ordinary work, ask the agent for the missing reflection using the
original message context. Recheck before final output, including turns with no
tools. When a message arrives mid-turn, finish the in-flight operation and check
the new message before the next action. Exempt reflection itself and its
required approval interactions from recursive checks.

Allow one recovery attempt for a message with no submitted call. If the host
cannot recover, the tool disappears, or the time budget expires, let the user
continue with a visible coverage warning. Never equate a warning with completed
screening. Disable enforcement independently of Traits if it disrupts sessions.

## 5. Test and roll out

Replay the motivating exchange with a stub decision model. Send the database
parameter question, reuse question, `Effect.provideService` suggestion and
“Proceed” as four distinct messages. Expect four separate summaries, one draft
from the third message and one approval prompt. Accepting that proposal alone
must trigger no fifth screening. Also test a mixed approval with new feedback.

Cover simultaneous delivery, edits, reconnects, duplicate calls, hidden tools,
unanswered decisions, timeouts and rejection. Verify the number of billed calls
with a fake provider. Check that summaries and message bodies never enter the
ledger or telemetry. Enable enforcement for one adapter only after every test
message has an explained outcome, no duplicate provider calls occur, and
interrupted flows can finish without an approval loop.
