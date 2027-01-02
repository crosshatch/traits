---
name: package-test-discovery
path:
  - package.json
  - vite.config.ts
  - packages/traits/test/**/*.ts
subject: Tests of the packed Traits CLI and the scripts and Vitest configuration that select them.
assertion: Use a distinct filename suffix for tests that install the packed CLI, such as *.package.ts. Select them by that convention in the package suite and let the source suite discover *.test.ts without explicit exclusions for package tests.
purpose: Adding a package test should keep the source suite independent of a build without having to update a list of tests to skip.
---
