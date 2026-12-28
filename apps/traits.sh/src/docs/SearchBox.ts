import { Array, Effect, Match, Option, Schema as S } from "effect"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import { Dialog, DialogDismissReason } from "effect/ui/kit"

import { keycap } from "../components/Classes.ts"
import { SearchIcon } from "../components/SearchIcon.ts"
import { SiteRoute } from "../routes.ts"
import { find } from "./Docs.ts"
import { type Result as Found, most, search } from "./Search.ts"

// The docs' search, in a dialog over the page. A button opens it, and so does
// `/` or ⌘K from anywhere. Type to see the best sections; Enter follows the
// first, and the arrows move through them (each a plain link the router takes).

const field = Html.ref("DocsSearch.field", "input")
const results = Array.makeBy(most, (index) => Html.ref(`DocsSearch.result.${index}`, "a"))

const SearchMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: { reason: DialogDismissReason },
  ChangedQuery: { query: S.String },
  PressedKey: { key: S.String, from: S.Finite },
  FollowedResult: {}
})

const focusResult = (index: number) =>
  index === -1
    ? HtmlCommand.focus(field, () => Component.noop)
    : HtmlCommand.focus(Array.getUnsafe(results, index), () => Component.noop)

// Follows an href through the Router, keeping its `#heading`: Enter in the
// field goes straight to the best result. Silent: the route change is the
// result.
class FollowLink extends Command.Service<FollowLink>()("docs/FollowLink", { args: { href: S.String } }) {}

const followLinkLayer = FollowLink.toLayer(
  Effect.gen(function* () {
    const router = yield* Router.Router
    return ({ href }) => router.navigate(href)
  })
)

// From the field (-1) or a result, where each key moves focus.
const keyTarget = (
  key: string,
  { from, count }: { readonly from: number; readonly count: number }
): number | undefined =>
  Match.value(key).pipe(
    Match.when("ArrowDown", () => (count === 0 ? undefined : Math.min(from + 1, count - 1))),
    Match.when("ArrowUp", () => (from === -1 ? undefined : from - 1)),
    // Enter in the field follows the first result; on a result the link does.
    Match.when("Enter", () => (from === -1 && count > 0 ? 0 : undefined)),
    Match.orElse(() => undefined)
  )

const Result = <M>(
  h: Html.H<M>,
  {
    found: { entry, snippet },
    index,
    onKey,
    followed
  }: {
    readonly found: Found
    readonly index: number
    readonly onKey: (event: { readonly key: string }) => M | undefined
    readonly followed: M
  }
) =>
  h.li.key(entry.href).children(
    h.a
      .ref(Array.getUnsafe(results, index))
      .class(
        "block px-4 py-3 no-underline outline-none hover:bg-fill focus-visible:bg-accent-soft",
        "focus-visible:shadow-[inset_2px_0_0_var(--color-accent)]"
      )
      .attr("href", entry.href)
      .on("keydown", onKey, { preventDefault: true })
      .on("click", followed)
      .children(
        h.span
          .class("block text-compact leading-[1.4] text-ink")
          .children(
            h.span
              .class("mr-2 font-mono text-caption tracking-[0.08em] text-faint uppercase")
              .children(`${entry.section} ·`),
            entry.page,
            entry.heading !== undefined && h.span.class("text-muted").children(` › ${entry.heading}`)
          ),
        h.span
          .class("mt-1 line-clamp-2 block text-ui leading-[1.55] text-muted")
          .children(
            ...Array.map(snippet, (part, at) =>
              at % 2 === 1 ? h.mark.class("bg-accent-soft px-[0.1em] text-accent").children(part) : part
            )
          )
      )
  )

const suggested = Array.flatMap(["introduction", "install", "first-trait", "configuration"], (slug) =>
  Option.toArray(find(slug))
)

const SearchBoxNoDeps = Html.component({
  name: "DocsSearch",
  // Two buttons are drawn, in the wide and the small-screen header: only one
  // should answer the shortcuts.
  props: S.Struct({ shortcut: S.Boolean }),
  model: S.Struct({ open: S.Boolean, query: S.String }),
  message: SearchMessage
}).make({
  init: () => ({ open: false, query: "" }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false, query: "" }),
    ChangedQuery: ($, { query }) => $.evolve({ query }),
    PressedKey: ($, { from, key }) => {
      const found = search($.model.query)
      const target = keyTarget(key, { from, count: found.length })
      if (target === undefined) {
        return $.model
      }
      const first = found[0]
      return key === "Enter" && first !== undefined
        ? $.evolve({ open: false, query: "" }).run(FollowLink.make({ href: first.entry.href }))
        : $.run(focusResult(target))
    },
    FollowedResult: ($) => $.evolve({ open: false, query: "" })
  },
  subscriptions: ({ model, props }) =>
    props.shortcut && !model.open
      ? [
          HtmlSubscription.keySequences([
            { key: "/", message: SearchMessage.RequestedOpen() },
            { key: "k", meta: true, message: SearchMessage.RequestedOpen(), whileTyping: true },
            { key: "k", ctrl: true, message: SearchMessage.RequestedOpen(), whileTyping: true }
          ])
        ]
      : [],
  view: (h, { open, query }) => {
    const { shortcut } = h.props
    const found = search(query)
    const onKey = (from: number) => (event: { readonly key: string }) =>
      keyTarget(event.key, { from, count: found.length }) !== undefined
        ? SearchMessage.PressedKey({ key: event.key, from })
        : undefined
    const listing = () => {
      if (query === "") {
        return h.div.children(
          h.p
            .class("m-0 px-4 pt-3 pb-2 font-mono text-caption tracking-[0.08em] text-faint uppercase")
            .children("Start here"),
          h.ul.class("m-0 grid list-none gap-1 p-0").children(
            ...Array.map(suggested, (doc) =>
              h.li.key(doc.slug).children(
                h.a
                  .class("block px-4 py-3 no-underline outline-none hover:bg-fill focus-visible:bg-accent-soft")
                  .attr("href", SiteRoute.Doc.href({ params: { slug: doc.slug } }))
                  .on("click", SearchMessage.FollowedResult())
                  .children(
                    h.span.class("block text-compact leading-[1.4] text-ink").children(doc.title),
                    h.span.class("mt-1 block text-ui leading-[1.55] text-muted").children(doc.description)
                  )
              )
            )
          )
        )
      }
      if (Array.isReadonlyArrayEmpty(found)) {
        return h.div
          .class("px-4 py-8 text-center")
          .children(
            h.p.class("m-0 text-compact text-ink").children(`Nothing matches “${query}”.`),
            h.p.class("m-0 mt-1 text-ui text-muted").children("Try a command, a setting, or fewer words.")
          )
      }
      return h.ul
        .class("m-0 grid list-none gap-1 p-0")
        .children(
          ...Array.map(found, (result, index) =>
            Result(h, { found: result, index, onKey: onKey(index), followed: SearchMessage.FollowedResult() })
          )
        )
    }
    return Dialog(h, {
      props: { open },
      onEmit: {
        RequestedOpen: () => SearchMessage.RequestedOpen(),
        RequestedClose: ({ reason }) => SearchMessage.RequestedClose({ reason }),
        Settled: () => undefined
      },
      view: (dialog) =>
        h.div.class("h-full").children(
          dialog
            .trigger(
              h.button.class(
                "block size-full px-6 font-mono text-small text-muted outline-none transition-colors hover:bg-fill hover:text-ink focus-visible:bg-fill focus-visible:text-ink"
              )
            )
            .attr("aria-label", "Search the docs")
            .children(
              h.span
                .class("flex items-center justify-center gap-4")
                .children(
                  h.span
                    .class("flex items-center gap-2 tracking-[0.08em] uppercase")
                    .children(SearchIcon(h, "size-[14px]"), "Search"),
                  shortcut &&
                    h.span
                      .class("flex gap-1")
                      .attr("aria-hidden", "true")
                      .children(
                        h.kbd.class(keycap, "font-sans text-[0.75rem]").children("⌘"),
                        h.kbd.class(keycap, "text-caption").children("K")
                      )
                )
            ),
          dialog.portal(h.div)?.children(
            dialog.backdrop(h.div.class("docs-search-backdrop fixed inset-0 bg-ink/25 backdrop-blur-[2px]")),
            dialog
              .viewport(
                h.div.class("fixed inset-0 grid justify-items-center overflow-y-auto px-4 pt-[12vh] pb-8 max-sm:pt-4")
              )
              .children(
                dialog
                  .popup(
                    h.div.class(
                      "docs-search-popup h-fit w-[min(40rem,100%)] overflow-hidden bg-paper shadow-[0_24px_64px_-16px_rgb(0_0_0/0.35)]",
                      "shadow-[0_24px_60px_-20px_color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
                    )
                  )
                  .children(
                    dialog.title(h.h2.class("sr-only")).children("Search the docs"),
                    h.div.class("flex items-center gap-3 bg-fill px-4").children(
                      h.span.class("text-muted").children(SearchIcon(h, "size-[18px]")),
                      dialog
                        .initialFocus(h.input)
                        .ref(field)
                        .class(
                          "min-w-0 flex-1 bg-transparent py-4 font-mono text-compact text-ink placeholder:text-muted focus:outline-none"
                        )
                        .attrs({
                          type: "text",
                          enterkeyhint: "go",
                          placeholder: "Search the docs",
                          autocomplete: "off",
                          spellcheck: "false",
                          "aria-label": "Search the docs",
                          "aria-controls": "docs-search-results"
                        })
                        .value(query)
                        .on("input", ({ value }) => SearchMessage.ChangedQuery({ query: value }))
                        .on("keydown", onKey(-1), { preventDefault: true }),
                      dialog
                        .close(h.button.class(keycap, "text-caption hover:text-ink"))
                        .attr("aria-label", "Close search")
                        .children("esc")
                    ),
                    h.div
                      .id("docs-search-results")
                      .class("max-h-[min(60vh,32rem)] overflow-y-auto p-2 max-sm:max-h-[70svh]")
                      .attr("aria-live", "polite")
                      .children(listing())
                  )
              )
          )
        )
    })
  }
})

export const SearchBox = SearchBoxNoDeps.pipe(Component.provide(followLinkLayer))
