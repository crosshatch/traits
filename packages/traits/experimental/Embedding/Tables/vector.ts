import { customType } from "drizzle-orm/sqlite-core"

import * as Vector from "../Vector.ts"

/** An embedding stored as its coordinates' little-endian 32-bit floats. */
export const vector = customType<{ readonly data: Vector.Vector; readonly driverData: Uint8Array }>({
  dataType: () => "blob",
  toDriver: Vector.toBytes,
  fromDriver: Vector.fromBytes
})
