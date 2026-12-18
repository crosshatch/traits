import { Array, Order, pipe, Predicate, Record } from "effect"

const order = Order.mapInput(Order.String, ([key]: [string, unknown]) => key)

/** JSON's replacer already visits each nested value. */
export const sortKeys = (value: unknown): unknown =>
  Predicate.isObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value

/** For serializers without a replacer, visit nested values while preserving array order. */
export const sortKeysDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) return Array.map(value, sortKeysDeep)
  return Predicate.isObject(value) ? sortKeys(Record.map(value, sortKeysDeep)) : value
}
