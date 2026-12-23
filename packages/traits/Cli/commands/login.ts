import { Command, Flag } from "effect/cli"

import * as GitRoot from "../../Git/GitRoot.ts"
import * as Store from "../Store.ts"

export const login = Command.make(
  "login",
  {
    store: Flag.String("store").pipe(Flag.withDescription("Trusted HTTPS Worker origin matching store.url."))
  },
  ({ store }) => Store.login(store)
).pipe(
  Command.withShortDescription("Authorize this repository's shared store through GitHub device login."),
  Command.provide(GitRoot.layer)
)
