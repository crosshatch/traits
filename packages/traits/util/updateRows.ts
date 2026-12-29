const up = (rows: number) => (rows > 0 ? `\u001B[${rows}A` : "")

/** The cursor starts and ends on the last row. Overwrite before clearing any stale suffix. */
export const updateRows = (previous: ReadonlyArray<string>, next: ReadonlyArray<string>) => {
  let first = 0
  while (first < previous.length && previous[first] === next[first]) {
    first++
  }
  const height = Math.max(previous.length, next.length)
  if (first === height) {
    return ""
  }

  const cursor = Math.max(0, previous.length - 1)
  let output = up(cursor - first)
  for (let i = first; i < height; i++) {
    output += `\r${i === first && first <= cursor ? "" : "\n"}`
    if (previous[i] !== next[i]) {
      output += `${next[i] ?? ""}\u001B[K`
    }
  }
  return output + up(height - Math.max(1, next.length))
}
