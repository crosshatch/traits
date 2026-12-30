import * as Context from "effect/Context"
import * as SynchronizedRef from "effect/SynchronizedRef"

import * as Spend from "./Spend.ts"

/** What the decision requests of this process have consumed so far. */
export const SpendTally = Context.Reference("traits/Decision/SpendTally", {
  defaultValue: () => SynchronizedRef.makeUnsafe(Spend.Spend.make({}))
})
