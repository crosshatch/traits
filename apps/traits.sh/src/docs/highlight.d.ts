declare module "virtual:docs/highlight" {
  const table: Record<string, ReadonlyArray<readonly [text: string, colour: string, italic?: 1]>[]>
  export default table
}
