# Journal (experimental)

No command turns the journal on, and no barrel outside this directory exports
it. It records every version of every trait and the reason for each change in
`traits.journal`, set aside until the feature is released.

`Evolution/evolve.ts` still calls `Journal.append`, which records nothing while
the `journal` column of the `settings` table is off, as it is in every store.

| File                       | What it holds                                                            |
| -------------------------- | ------------------------------------------------------------------------ |
| `Journal.ts`               | `enable`, `disable`, `enabled`, `read` and `append`.                     |
| `JournalEntry.ts`          | One record: a version of a trait file, or an evolution between them.     |
| `Lineage.ts`               | The verified journal, indexed by the versions each came from and led to. |
| `JournalIntegrityError.ts` | How a journal failed verification.                                       |

## Putting it back to use

- Add a `traits journal` command with `enable`, `status` and `disable` to
  `Cli/Cli.ts`.
- Say in the `evolve` tool description in `Mcp/Evolve.ts` what the journal
  retains.
- Document the command in `docs/cli.md` and `traits.journal` in
  `docs/environment.md`.
