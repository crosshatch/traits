// Class lists that several views share. Each one has no size or colour of
// its own where callers vary them, so a caller never sets two conflicting
// utilities on one element.

/**
 * Small capitals above a heading or a group, in the mono face: the interface
 * speaks in mono, the prose in the serif. Add a `text-*` size and colour.
 */
export const eyebrow = "font-mono font-medium uppercase leading-[1.8] tracking-[0.08em]"

/** A chapter's title. */
export const chapterTitle = "my-4 text-[clamp(2.4rem,5.5vw,4.4rem)] leading-[1.02] font-medium tracking-[-0.055em]"

/** A section title inside a chapter. Add a `text-*` size and margins. */
export const subhead = "leading-[1.15] font-medium tracking-[-0.035em]"

/** Secondary copy: smaller and muted. */
export const smallNote = "text-[1rem] leading-[1.65] text-muted"

/**
 * A stamp: a claim set over running text in the mono face's bold capitals,
 * on a soft accent pill. As a link it fills with the accent under the pointer.
 */
export const stamp =
  "bg-accent-soft px-[0.55ch] py-[0.1em] font-mono text-[0.78em] font-bold tracking-[0.04em] whitespace-nowrap text-accent uppercase no-underline transition-colors hover:bg-accent hover:text-paper focus-visible:bg-accent focus-visible:text-paper"

/** A key on the keyboard: a small cap with a raised bottom edge. Add a `text-*` size. */
export const keycap =
  "inline-grid h-[1.375rem] min-w-[1.375rem] place-items-center border border-rule px-[0.3rem] font-mono leading-none text-muted"
