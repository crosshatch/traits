# Contributing

Bug reports and feature requests go in
[issues](https://github.com/crosshatch/traits/issues). Questions and ideas go in
[discussions](https://github.com/crosshatch/traits/discussions). Report
vulnerabilities as [SECURITY.md](SECURITY.md) describes.

## Setup

You need the Node.js version in [.node-version](.node-version) and the pnpm
version in the `packageManager` field of [package.json](package.json).

```sh
pnpm install
```

## Making a change

1. Branch from `main`.
2. Run `pnpm check`. It lints, type-checks, builds and tests, as CI does.
3. Run `pnpm tasks codegen` and commit what it changes. CI cannot push the
   result to a fork.
4. Commit. A pre-commit hook, installed by `pnpm install`, runs `vp check` on
   what you staged and refuses the commit if it fails.
   `pnpm exec vp check --fix` fixes formatting and what lint can fix by itself.
5. If the change affects the published `traits` package, run `pnpm changeset`
   and commit the file it writes.

`pnpm test` runs `*.test.ts` files from source without a build. After
`pnpm build`, use `pnpm test:package` to run `*.package.ts` files. The CLI test
installs the tarball in a temporary project with strict peer dependencies, and
upgrades a project from the latest release on npm, so it needs registry access.
`pnpm check` runs both suites.

## Pull requests

- Title the pull request with a sentence in the imperative, such as "Leave
  oversized files out of the baseline". Pull requests are squashed, and the
  title becomes the commit on `main`.
- Say what changed and how you tested it.
- Workflows on a pull request from a fork wait for a maintainer to approve them.
- Pull requests merge through a merge queue, which runs the checks again on the
  result of the merge.

## License

Contributions are licensed under [Apache-2.0](LICENSE).
