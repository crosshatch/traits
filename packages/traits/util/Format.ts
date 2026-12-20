export const count = (n: number) => n.toLocaleString("en-US")

export const pluralize = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`
