import * as Argument from "effect/cli/Argument"
import * as Option from "effect/Option"

export const directory = Argument.String("directory").pipe(
  Argument.withDescription(
    "A directory to look in for traits Git does not list for the project, relative to the current directory, such as a submodule or a package in node_modules. Give it the first time traits are taken from a place. The submodules and packages of traits that already have a ruling are always looked in, and for any other place the directories that hold them."
  ),
  Argument.optional,
  Argument.map(Option.getOrUndefined)
)
