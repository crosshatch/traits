import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as S from "effect/Schema"
import * as Command from "effect/ui/Command"
import * as Component from "effect/ui/Component"
import * as Html from "effect/ui/html/Html"

// The theme lives on <html data-theme>, which index.html restores before
// paint. Storage can be refused, such as in a private window; the toggle
// still applies for this page.
const ToggleTheme = Command.make("ThemeToggle/ToggleTheme", {}, () =>
  Effect.sync(() => {
    const root = document.documentElement
    const dark =
      root.dataset.theme === undefined
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : root.dataset.theme === "dark"
    const next = dark ? "light" : "dark"
    root.dataset.theme = next
    Array.forEach(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'), (meta) => {
      meta.content = dark ? "#f7f6f3" : "#0f0e0d"
    })
    Result.try(() => localStorage.setItem("traits-theme", next))
    return Component.noop
  })
)

const label = "Switch between light and dark mode"

export const ThemeToggle = Html.component({
  name: "ThemeToggle",
  model: S.Null,
  message: S.Literal("ClickedToggle")
}).make({
  init: () => null,
  update: ($) => $.run(ToggleTheme.make()),
  view: (h) =>
    h.button
      .class(
        "grid size-10 shrink-0 place-items-center p-[5px] text-muted hover:text-accent enabled:active:opacity-75",
        "max-sm:min-h-11 max-sm:min-w-11"
      )
      .attrs({ type: "button", "aria-label": label, title: label })
      .on("click", "ClickedToggle")
      .children(
        h.svg
          .class("size-[22px]")
          .attrs({
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "1",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "aria-hidden": "true"
          })
          .children(
            h.g
              .class("text-[color:light-dark(transparent,currentColor)]")
              .children(
                h.circle.attrs({ cx: "12", cy: "12", r: "3.5" }),
                h.circle.attrs({ cx: "12", cy: "12", r: "2", "stroke-width": "0.6" }),
                h.path.attr(
                  "d",
                  "m12 1-1 6h2Zm0 22-1-6h2ZM1 12l6-1v2Zm22 0-6-1v2ZM4.2 4.2l3.5 2.1-1.4 1.4Zm15.6 0-2.1 3.5-1.4-1.4ZM4.2 19.8l2.1-3.5 1.4 1.4Zm15.6 0-3.5-2.1 1.4-1.4Z"
                ),
                h.path.attr(
                  "d",
                  "m8.2 2.8 1 2.5m5.6 13.4 1 2.5M2.8 8.2l2.5 1m13.4 5.6 2.5 1m-5.4-13-1 2.5M9.2 18.7l-1 2.5M2.8 15.8l2.5-1m13.4-5.6 2.5-1"
                )
              ),
            h.g
              .class("text-[color:light-dark(currentColor,transparent)]")
              .children(
                h.path.attr("d", "M17.5 19.5A8.5 8.5 0 0 1 10 3a9 9 0 0 0 7.5 16.5Z"),
                h.path.attrs({ d: "M7 6.5a6.5 6.5 0 0 0 1 10.7", "stroke-width": "0.6" }),
                h.path.attr("d", "m18 3 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"),
                h.circle.attrs({ cx: "21", cy: "14", r: "0.6", fill: "currentColor", stroke: "none" })
              )
          )
      )
})
