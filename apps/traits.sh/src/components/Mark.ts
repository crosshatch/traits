import * as Array from "effect/Array"
import * as String from "effect/String"
import type * as Html from "effect/ui/html/Html"

// Marcellus SC's T in font units: 1223 wide, its cap 1442 tall above the baseline.
const letter =
  "M520-391L520-1346Q402-1346 307-1336Q212-1325 143-1313L143-1313Q63-1298 0-1280L0-1280L29-1442Q41-1441 65-1440Q89-1439 119-1438Q148-1437 181-1437Q213-1436 242-1436Q271-1435 294-1435Q316-1434 326-1434L326-1434L897-1434Q907-1434 930-1435Q952-1435 981-1436Q1010-1436 1043-1437Q1075-1437 1105-1438Q1134-1439 1158-1440Q1182-1441 1194-1442L1194-1442L1223-1280Q1159-1298 1079-1313L1079-1313Q1010-1325 915-1336Q820-1346 702-1346L702-1346L702-391Q702-306 705-243Q707-179 711-133Q714-87 720-56Q725-25 731-4L731-4L731 0L492 0L492-4Q498-25 503-56Q508-87 512-133Q516-179 518-243Q520-306 520-391L520-391Z"
// Engraving across the T: 14-unit lines every 40 units, phased with the `hatched` utility.
const hatching =
  "M15 -1363L91 -1439M2 -1294L146 -1437M61 -1296L202 -1436M133 -1311L257 -1435M201 -1322L313 -1434M266 -1331L369 -1434M329 -1338L426 -1434M391 -1342L482 -1434M450 -1345L539 -1434M507 -1346L595 -1434M520 -1302L652 -1434M520 -1245L709 -1434M520 -1189L765 -1434M520 -1132L702 -1314M733 -1346L822 -1434M520 -1076L702 -1258M789 -1344L878 -1434M520 -1019L702 -1201M843 -1342L935 -1435M520 -963L702 -1145M895 -1338L993 -1436M520 -906L702 -1088M946 -1332L1051 -1437M520 -850L702 -1032M996 -1326L1109 -1438M520 -793L702 -975M1046 -1318L1167 -1440M520 -736L702 -918M1094 -1310L1199 -1415M520 -680L702 -862M1141 -1300L1207 -1367M520 -623L702 -805M1186 -1290L1216 -1319M520 -567L702 -749M520 -510L702 -692M520 -454L702 -636M520 -397L702 -579M520 -340L702 -522M519 -283L702 -466M517 -225L702 -409M514 -165L702 -353M509 -103L703 -297M500 -37L705 -242M519 0L707 -188M576 0L710 -135M632 0L715 -83M689 0L724 -35"
const loop =
  "M1171 -540L1167 -504L1157 -469L1140 -437L1118 -409L1092 -386L1062 -367L1031 -354L999 -346L967 -342L935 -343L904 -347L875 -353L847 -363L820 -374L795 -387L771 -401L748 -417L727 -433L706 -450L686 -468L667 -485L648 -503L629 -522L611 -540L593 -558L574 -577L555 -595L536 -612L516 -630L495 -647L474 -663L451 -679L427 -693L402 -706L375 -717L347 -727L318 -733L287 -737L255 -738L223 -734L191 -726L160 -713L130 -694L104 -671L82 -643L65 -611L55 -576L51 -540L55 -504L65 -469L82 -437L104 -409L130 -386L160 -367L191 -354L223 -346L255 -342L287 -343L318 -347L347 -353L375 -363L402 -374L427 -387L451 -401L474 -417L495 -433L516 -450L536 -468L555 -485L574 -503L593 -522L611 -540L629 -558L648 -577L667 -595L686 -612L706 -630L727 -647L748 -663L771 -679L795 -693L820 -706L847 -717L875 -727L904 -733L935 -737L967 -738L999 -734L1031 -726L1062 -713L1092 -694L1118 -671L1140 -643L1157 -611L1167 -576L1171 -540Z"
const crossing =
  "M704 -452L687 -466L672 -481L656 -495L641 -510L626 -525L611 -540L596 -555L581 -570L566 -585L550 -599L535 -614L518 -628"

const Flow = <M>(h: Html.H<M>) =>
  h.g.class("engrave-late").children(
    ...Array.map([28, 23, 18, 13, 8, 3], (length) =>
      h.path
        .class("mark-flow")
        .key(`${length}`)
        .style({ "--offset": `${length / 2}` })
        .attrs({
          d: loop,
          stroke: "color-mix(in srgb, var(--color-accent), white 70%)",
          "stroke-width": "46",
          "stroke-dasharray": `${length} ${50 - length}`,
          opacity: ".1",
          pathLength: "100"
        })
    )
  )

const art = <M>(h: Html.H<M>, engraved: boolean) => [
  h.path.class("engrave-loop").attrs({ d: loop, stroke: "var(--color-accent)", "stroke-width": "46", pathLength: "1" }),
  ...(engraved
    ? [
        Flow(h),
        h.path
          .class("engrave-letter")
          .attrs({ d: letter, stroke: "var(--color-ink)", "stroke-width": "22", pathLength: "1" }),
        h.g.attrs({ stroke: "var(--color-ink)", "stroke-width": "14" }).children(
          ...Array.map(Array.filter(String.split(hatching, "M"), String.isNonEmpty), (line, index) =>
            h.path
              .class("engrave-line")
              .key(`${index}`)
              .style({ "--line": `${index}` })
              .attrs({ d: `M${line}`, pathLength: "1" })
          )
        )
      ]
    : [h.path.attrs({ d: letter, fill: "var(--color-ink)" })]),
  h.path.class("engrave-late").attrs({ d: crossing, stroke: "var(--color-paper)", "stroke-width": "110" }),
  h.path.class("engrave-late").attrs({ d: crossing, stroke: "var(--color-accent)", "stroke-width": "46" }),
  ...(engraved
    ? [
        h.mask
          .attrs({
            id: "mark-crossing",
            maskUnits: "userSpaceOnUse",
            x: "0",
            y: "-1442",
            width: "1223",
            height: "1442"
          })
          .children(h.path.attrs({ d: crossing, stroke: "white", "stroke-width": "46" })),
        h.g.attr("mask", "url(#mark-crossing)").children(Flow(h))
      ]
    : [])
]

/** The Traits mark, sized by its caller: the solid T with the loop woven through it. */
export const Mark = <M>(h: Html.H<M>, size: string) =>
  h.svg
    .class("shrink-0", size)
    .attrs({ viewBox: "-120 -1453 1463 1463", fill: "none", "aria-hidden": "true" })
    .children(...art(h, false))

/**
 * The mark as the T of a word set in the wordmark face: as tall as the face's
 * capitals and sitting on the baseline, so the letters after it follow on.
 * `tracking` spaces it from the next letter as the word's letter-spacing would.
 * Engraved, it is hatched to continue into letters marked `hatched`; keep it
 * solid where the word is too small for the lines to resolve.
 */
export const MarkLetter = <M>(h: Html.H<M>, props: { readonly tracking: string; readonly engraved: boolean }) =>
  h.svg
    .class("inline h-[0.704em] w-auto overflow-visible align-baseline", props.tracking)
    .attrs({ viewBox: "0 -1442 1223 1442", fill: "none", "aria-hidden": "true" })
    .children(...art(h, props.engraved))

/**
 * The letters of the Traits wordmark, for an element set in the wordmark face
 * whose `--tracking` is its letter-spacing.
 */
export const Wordmark = <M>(h: Html.H<M>) => [
  MarkLetter(h, { tracking: "mr-(--tracking)", engraved: true }),
  h.span.class("hatched").children("raits")
]
