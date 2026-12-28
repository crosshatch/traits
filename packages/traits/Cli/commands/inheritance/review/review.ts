import { Command, Flag } from "effect/cli"

import { allowance, dotenv, unpriced, Verbose } from "../../../Flags.ts"
import * as Handler from "../../../Handler.ts"
import { directory } from "../directory.ts"

const params = {
  directory,
  unattended: Flag.Boolean("unattended").pipe(
    Flag.withDefault(false),
    Flag.withDescription(
      "Give each trait the recommended ruling without asking: disable a duplicate of a trait already checked against, enable the rest. Stops at the first trait that contradicts another."
    )
  ),
  fixViolations: Flag.Boolean("fix-violations").pipe(
    Flag.withDefault(false),
    Flag.withDescription(
      "After a trait is enabled, have the agent fix the violations it finds, dismiss false positives and verify the edits."
    )
  ),
  allowance,
  unpriced,
  dotenv
}

export type Args = Command.Command.Config.Infer<typeof params>

export const review = Command.make("review", params).pipe(
  Command.withShortDescription("Review, one at a time, the traits from outside the project to check against."),
  Command.withDescription(
    "Goes through the traits that Git does not list for the project and that have no ruling yet, such as those of a submodule or a package in node_modules, including ones whose definitions changed since their ruling. For each, it shows the definition, the traits already checked against that it duplicates, contradicts or overlaps, and the files it would flag, then asks whether to enable it, disable it or skip it. Rulings are saved in traits.json with the digest of the definition they were made about, so commit it. A trait that duplicates one already checked against, or that has a prelude, is not checked against until it is enabled, so its prelude never has an agent act before you approve it. Suspicions against an enabled trait do not stop the review, which names those traits when it ends. Exits with 1 when a trait needs attention: a contradiction in an unattended review or checks that could not be finished, which stop the review, or suspicions that remain once it is through. Stopping or skipping by choice exits with 0, and 3 means the setup has to be fixed."
  ),
  Command.withHandler(Handler.lazy(() => import("./handle.ts"))),
  Command.withGlobalFlags([Verbose])
)
