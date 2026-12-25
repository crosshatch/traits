---
name: event-driven-change-detection-over-polling
path: "**/*.{ts,tsx}"
subject: Code that monitors external state with an available change event source
assertion: Subscribe to change events instead of polling at fixed intervals. Timers for known expirations are fine.
purpose: Respond promptly to changes and avoid repeated reads while the resource is idle.
---
