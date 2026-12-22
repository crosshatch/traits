---
name: preserve-original-errors-until-public-mapping
path: "**/*.{ts,tsx,mts,cts}"
subject: Intermediate Results where the consumer only distinguishes success from failure and assigns a single public reason for failure. Exclude a function that wraps its own failures in its domain error while keeping the original as the cause.
assertion: Keep the original error in the Result and assign the public reason when consuming the failure. Preserve the boundary between recoverable and fatal errors.
purpose: Avoid redundant conversions and retain the original cause until the caller needs a public reason.
---

For example, cache an input read failure as InputResolutionError and assign Unreadable when rejecting a dismissal. Keep pinning failures in the Effect error channel.
