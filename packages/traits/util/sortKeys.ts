import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type * as S from "effect/Schema"

const order = Order.mapInput(Order.String, ([key]: [string, S.Json]) => key)

const isJsonObject = (value: S.Json): value is S.JsonObject => Predicate.isObjectKeyword(value) && !Array.isArray(value)

/** JSON's replacer already visits each nested value. */
export const sortKeys = (value: S.Json): S.Json =>
  isJsonObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value
