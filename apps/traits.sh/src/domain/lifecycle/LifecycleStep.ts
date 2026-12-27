export interface LifecycleStep {
  readonly title: string
  readonly heading: string
  readonly description: string
  /** The step's own colour: its numeral, the accent of its engraving and the glow behind it. */
  readonly tint: string
  readonly illustration: {
    /** The engraving's file stem under public/loop/: `<name>-ink.webp` and `<name>-accent.webp`. */
    readonly name: "reflect" | "propose" | "check" | "fix" | "revise"
    readonly description: string
  }
}

export const steps: ReadonlyArray<LifecycleStep> = [
  {
    title: "Reflect",
    heading: "Every message is screened.",
    description:
      "Before it answers, the agent asks whether your message holds a lasting preference. Most don’t, and nothing changes.",
    tint: "light-dark(#3f6f6a, #8cc2bb)",
    illustration: {
      name: "reflect",
      description: "Lines of text pass through a dotted screen; one, in the accent, stays caught on it."
    }
  },
  {
    title: "Propose",
    heading: "You decide what it keeps.",
    description:
      "When one does, the agent drafts a trait and compares it with the ones you keep. Approve it, edit it, or skip it.",
    tint: "var(--color-accent)",
    illustration: {
      name: "propose",
      description: "A line in the accent reaches a fork: one branch joins a stack of kept lines, the other fades out."
    }
  },
  {
    title: "Check",
    heading: "Every change is checked.",
    description:
      "After each edit, the agent checks the changed files against your traits. Only what changed is checked again.",
    tint: "light-dark(#4f6a8a, #93b0d4)",
    illustration: {
      name: "check",
      description: "A plain lens over three lines of code; the line under the lens is in the accent."
    }
  },
  {
    title: "Fix",
    heading: "Fixed, or shown to be fine.",
    description:
      "The agent fixes each real deviation with a minimal edit, and dismisses a false positive with evidence.",
    tint: "var(--color-pass)",
    illustration: {
      name: "fix",
      description: "Engraved lines of code; one is struck through and a pen nib writes its replacement in the accent."
    }
  },
  {
    title: "Revise",
    heading: "Traits change with you.",
    description:
      "When two traits repeat or contradict each other, the agent proposes a merge or a narrower scope for you to approve.",
    tint: "light-dark(#94701d, #d9b25e)",
    illustration: {
      name: "revise",
      description: "Two lines join into one, which splits into two again; one of the new lines is in the accent."
    }
  }
]
