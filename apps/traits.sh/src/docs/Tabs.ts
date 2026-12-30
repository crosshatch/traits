import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as S from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as Html from "effect/ui/html/Html"
import * as HtmlCommand from "effect/ui/html/HtmlCommand"
import * as UiSchema from "effect/ui/UiSchema"

// `::::Tabs` around `:::Tab{label="…"}` panels: one panel shows at a time.
// Every panel is in the page, so a server render (and a reader without
// JavaScript) has them all; CSS in styles.css hides the inactive ones by
// `data-active`.

const most = 10
const buttons = Array.makeBy(most, (index) => Html.ref(`DocTabs.${index}`, "button"))

const TabsMessage = UiSchema.TaggedEnum({
  Chose: { index: S.Natural },
  PressedKey: { key: S.String }
})

const keyTarget = (
  key: string,
  { index, count }: { readonly index: number; readonly count: number }
): number | undefined =>
  Match.value(key).pipe(
    Match.when("Home", () => 0),
    Match.when("End", () => count - 1),
    Match.when("ArrowLeft", () => (index - 1 + count) % count),
    Match.when("ArrowRight", () => (index + 1) % count),
    Match.orElse(() => undefined)
  )

export const Tabs = Html.component({
  name: "DocTabs",
  props: S.Struct({ id: S.String, labels: S.Array(S.String) }),
  model: S.Struct({ active: S.Natural }),
  message: TabsMessage,
  slots: ["panels"]
}).make({
  init: () => ({ active: 0 }),
  update: {
    Chose: ($, message) => $.evolve({ active: message.index }),
    PressedKey: ($, message) => {
      const active = keyTarget(message.key, { index: $.model.active, count: Math.min($.props.labels.length, most) })
      if (active === undefined) {
        return $.model
      }
      return $.evolve({ active }).run(HtmlCommand.focus(Array.getUnsafe(buttons, active), () => Component.noop))
    }
  },
  view: (h, { active }) => {
    const { id, labels } = h.props
    const count = Math.min(labels.length, most)
    return h.div.class("my-8").children(
      h.div
        .class("flex gap-x-5 gap-y-2 overflow-x-auto border-b border-rule max-sm:flex-wrap")
        .attr("role", "tablist")
        .on(
          "keydown",
          ({ key }) =>
            keyTarget(key, { index: active, count }) === undefined ? undefined : TabsMessage.PressedKey({ key }),
          { preventDefault: true }
        )
        .children(
          Array.map(labels.slice(0, count), (label, index) =>
            h.button
              .class(
                Array.join(
                  [
                    "relative -mb-px shrink-0 border-b px-0 pt-0 pb-[0.4rem] font-mono text-small tracking-[0.04em]",
                    "border-transparent text-muted hover:text-ink",
                    "aria-selected:border-accent aria-selected:text-ink"
                  ],
                  " "
                )
              )
              .key(`${index}`)
              .ref(Array.getUnsafe(buttons, index))
              .attrs({
                type: "button",
                role: "tab",
                "aria-selected": `${index === active}`,
                "aria-controls": `${id}-panels`,
                tabindex: index === active ? "0" : "-1"
              })
              .on("click", TabsMessage.Chose({ index }))
              .children(label)
          )
        ),
      h.div
        .class("doc-tab-panels pt-2")
        .id(`${id}-panels`)
        .attrs({ "data-active": `${active}`, "aria-live": "polite" })
        .children(h.slots.panels)
    )
  }
})
