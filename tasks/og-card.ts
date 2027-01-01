import * as Array from "effect/Array"
import * as Command from "effect/cli/Command"
import * as Flag from "effect/cli/Flag"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as String from "effect/String"
import * as ProcessUtil from "traits/util/ProcessUtil.ts"

const width = 1200
const height = 630
const density = 4
const cardFile = /^og-v(?<version>\d+)\.png$/u
const cardReference = /og-v\d+\.png/gu

export const ogCard = Command.make("og-card", {
  url: Flag.String("url").pipe(
    Flag.withDefault("http://localhost:5173/og"),
    Flag.withDescription("The card page to render. `pnpm --filter traits.sh dev` serves it here.")
  )
}).pipe(
  Command.withDescription(
    "Render the site's /og page, which only its dev server serves, into apps/traits.sh/public under the next og-v<n>.png name, remove the previous one and point index.html at it. Social sites cache a card by its URL, so each render gets a new name. Needs agent-browser on the PATH and sips, which macOS includes."
  ),
  Command.withHandler(
    Effect.fn("tasks.ogCard")(function* (params) {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const site = path.resolve("apps/traits.sh")
      const assets = path.join(site, "public")
      const index = path.join(site, "index.html")

      const entries = yield* fs.readDirectory(assets)
      const previous = Array.filter(entries, (entry) => cardFile.test(entry))
      const version = Array.reduce(
        Array.map(previous, (entry) => Number(cardFile.exec(entry)?.groups?.version)),
        0,
        Order.max(Order.Number)
      )
      const name = `og-v${version + 1}.png`

      const browser = (...args: ReadonlyArray<string>) =>
        ChildProcess.make("agent-browser", ["--session", "og-card", ...args]).pipe(ProcessUtil.run, ProcessUtil.checked)

      yield* Effect.gen(function* () {
        const scratch = yield* fs.makeTempDirectoryScoped()
        const screenshot = path.join(scratch, "card.png")
        yield* Effect.addFinalizer(() => Effect.ignore(browser("close")))
        yield* browser("set", "media", "light", "reduced-motion")
        yield* browser("set", "viewport", `${width}`, `${height}`, `${density}`)
        yield* browser("open", params.url)
        yield* browser("eval", "document.fonts.ready.then(() => document.fonts.size)")
        yield* browser("screenshot", screenshot)
        yield* ChildProcess.make("sips", [
          "-z",
          `${height}`,
          `${width}`,
          screenshot,
          "--out",
          path.join(assets, name)
        ]).pipe(ProcessUtil.run, ProcessUtil.checked)
      }).pipe(Effect.scoped)

      yield* Effect.forEach(previous, (entry) => fs.remove(path.join(assets, entry)), {
        concurrency: "unbounded",
        discard: true
      })
      yield* fs
        .readFileString(index)
        .pipe(Effect.flatMap((html) => fs.writeFileString(index, String.replaceAll(cardReference, name)(html))))
      yield* Console.log(`Wrote ${path.join(assets, name)}`)
    })
  )
)
