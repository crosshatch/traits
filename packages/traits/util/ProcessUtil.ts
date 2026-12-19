import { Predicate } from "effect"

/** Whether a process with this ID exists on this machine, including one this process may not signal. */
export const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (cause) {
    return Predicate.hasProperty(cause, "code") && cause.code === "EPERM"
  }
}
