---
name: domain-neutral-process-helpers-in-util
path: packages/traits/**/*.ts
subject: Subprocess helpers shared across domains such as Agent and Git.
assertion: Keep reusable process handling in util/ independent of domain-specific state, errors and telemetry. Leave those responsibilities with the calling domain.
purpose: Allow different callers to reuse process handling without taking on another domain’s dependencies.
---
