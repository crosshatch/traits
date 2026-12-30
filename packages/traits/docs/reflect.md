---
title: Learning from feedback
description: How your agent notices feedback worth keeping as a trait.
section: Teaching your agent
order: 1
---

# Learning from feedback

You teach your agent the way you would teach a colleague: by reacting to its
work. "Don't wrap that callback in an arrow." "Why is this a class?" Most of
what you say applies only to the change in front of you. Some of it is a
practice you would want kept everywhere, and saying it twice is what Traits
exists to save you from.

`reflect` is how your agent tells the two apart. It calls `reflect` on the
messages you send, alongside the first step of its work, and Traits decides
whether each one holds a practice worth keeping. You hear about it only when
there is a trait to propose or something needs your attention.

## What the agent sends

Traits never sees the conversation. The agent sends a short summary of the new
feedback in `insight`, up to 4,000 characters, describing the practice, the
alternative, the rationale and any limits the message supports, with the
reviewed code as an example. Secrets, personal details and raw transcripts are
left out.

```json
{
  "insight": "The reviewer asked for JSDoc above the type alias so editor hover shows the domain explanation."
}
```

The agent screens each message separately as it arrives, even mid-turn,
including questions, corrections and routine requests. It skips messages that
only say to proceed, retry or stop, and replies that only accept or decline a
pending proposal. Approving a practice the agent suggested is feedback, even
when all you say is "yes". For a mixed reply it summarizes only the new
feedback.

## Screening

The decision model reads the summary and decides whether it holds guidance for
future decisions, as opposed to a requirement of the feature at hand. Requiring
a destination when adding a trait describes how one feature behaves. Deciding
whether a trait belongs in a shared or a project collection is a judgment that
will come up again. Only the second warrants a trait.

`reflect` answers in one of three ways:

- **Nothing to keep.** A routine or uncertain message returns the outcome
  `None`, and the agent carries on.
- **Skipped.** When the model leaves the question unanswered, `reflect` returns
  the outcome `Skipped`, and the agent carries on without retrying.
- **Draft.** When the model is at least 65% confident the feedback holds a
  practice, `reflect` returns the outcome `Draft`, with the steps for drafting
  it in its `next`.

## Related traits

Before returning a draft, Traits compares the summary with every existing trait,
one question per trait, and returns up to ten that the feedback may repeat,
contradict or refine, most probable first, with the directories that already
hold traits:

```json
{
  "outcome": {
    "_tag": "Draft",
    "related": [
      {
        "trait": "style.traits/document-types.md",
        "relation": "refines",
        "probability": 0.82
      }
    ],
    "directories": ["style.traits"],
    "next": ["Draft one minimal, self-contained trait…"]
  }
}
```

| Relation      | Meaning                                                             |
| ------------- | ------------------------------------------------------------------- |
| `covered`     | The trait already requires the practice.                            |
| `contradicts` | Following the feedback would violate the trait.                     |
| `refines`     | The feedback would narrow or extend the trait, or add an exception. |

The relations are estimates from the summary alone, so the agent reads each
related trait before drafting. Without funding, or when the model cannot be
reached, `reflect` returns no related traits.

## Drafting

Traits does not draft. The agent drafts from the conversation, following the
steps in `next`: one minimal, self-contained trait for each distinct practice,
at the broadest scope the feedback supports.

- Most feedback yields one trait. The reviewed location is usually an example,
  not the limit: a request to match on a union in a server module can guide
  branching in a parser too.
- Explicit limits are kept. If you said "only in server handlers", the trait
  says so.
- An explicitly one-off edit does not make a convention.
- Where a related trait already covers the practice, the agent proposes nothing.
  Where the practice contradicts or refines one, it proposes a change to that
  trait instead of a second trait for the same practice.

The draft goes to you for approval with `proposeTraits`; see
[approving traits](adopting.md). Nothing is written until you approve it.

## Cost

Screening and the related-trait comparisons ask the decision model, which
[costs](cost.md) a little on every message, and the comparisons are not saved.
To stop it, turn Traits off. See
[turning Traits on and off](mcp.md#turning-traits-on-and-off).
