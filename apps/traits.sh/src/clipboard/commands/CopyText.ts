import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"
import * as Command from "effect/ui/Command"

/**
 * What a copy button shows: the clipboard took the text, refused it (such as
 * without permission), or two seconds passed and the button is back at rest.
 */
export type CopyStatus = typeof CopyStatus.Type
export const CopyStatus = S.Literals(["Copied", "Copy unavailable", "Idle"])

export class ClipboardWriteError extends S.TaggedError<ClipboardWriteError, { readonly brand: unique symbol }>()(
  "ClipboardWriteError",
  {}
) {}

// A second click restarts the two seconds ("switch" interrupts the last run).
export const CopyText = Command.make(
  "Clipboard/CopyText",
  { args: { text: S.String }, stream: true, mode: "switch" },
  (args) =>
    Stream.fromEffect(
      Effect.tryPromise({
        try: () => navigator.clipboard.writeText(args.text),
        catch: () => ClipboardWriteError.make({})
      }).pipe(
        Effect.match({
          onSuccess: (): CopyStatus => "Copied",
          onFailure: (): CopyStatus => "Copy unavailable"
        })
      )
    ).pipe(Stream.concat(Stream.fromEffect(Effect.sleep("2 seconds").pipe(Effect.as<CopyStatus>("Idle")))))
)
