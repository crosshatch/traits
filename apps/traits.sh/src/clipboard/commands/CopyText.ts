import { Effect, Schema as S, Stream } from "effect"
import { Command } from "effect/ui"

/**
 * What a copy button shows: the clipboard took the text, refused it (such as
 * without permission), or two seconds passed and the button is back at rest.
 */
export const CopyStatus = S.Literals(["Copied", "Copy unavailable", "Idle"])
export type CopyStatus = typeof CopyStatus.Type

export class ClipboardWriteError extends S.TaggedError<ClipboardWriteError, { readonly brand: unique symbol }>()(
  "ClipboardWriteError",
  {}
) {}

// A second click restarts the two seconds ("switch" interrupts the last run).
export const CopyText = Command.make(
  "Clipboard/CopyText",
  { args: { text: S.String }, stream: true, mode: "switch" },
  ({ text }) =>
    Stream.fromEffect(
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(text),
        catch: () => ClipboardWriteError.make({})
      }).pipe(
        Effect.match({
          onSuccess: (): CopyStatus => "Copied",
          onFailure: (): CopyStatus => "Copy unavailable"
        })
      )
    ).pipe(Stream.concat(Stream.fromEffect(Effect.sleep("2 seconds").pipe(Effect.as<CopyStatus>("Idle")))))
)
