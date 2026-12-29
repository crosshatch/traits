import { Array, pipe, String } from "effect"

/** Directory names that hold test code. */
export const testDirectories: ReadonlySet<string> = new Set(["test", "tests", "__tests__"])

const testFile = /\.(?:test|spec)\.[cm]?[jt]sx?$/u

/** Whether a file is test code: a `*.test.*` or `*.spec.*` file, or any file under a test directory. */
export const isTestCode = (filename: string): boolean =>
  testFile.test(filename) ||
  Array.some(pipe(filename, String.replaceAll("\\", "/"), String.split("/")), (segment) => testDirectories.has(segment))
