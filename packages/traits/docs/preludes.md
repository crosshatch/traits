# Gathering context with preludes

A `prelude` asks an agent to gather facts that the decision model cannot infer
from the file alone. For example, a trait about a module's public API might
include this line in its frontmatter:

```yaml
prelude: List the files that import this module and the exports they use.
```

For each matching file, Traits runs the prelude before checking the trait's
assertion. The decision model receives the findings alongside the trait's
guidance. Traits reuses the findings across excerpts and rechecks of that file,
then gathers fresh evidence on the next evaluation.

If the agent is missing, the command fails or times out, or the reply is blank,
Traits marks the check incomplete with `PreludeFailed` and records the failure
kind in `reason.reason._tag`. Depending on the failure, the report includes
the missing permission, platform error tag (`platformError`), or exit code.
Timeouts are recorded as `Timeout`. The report omits the command, stderr,
and raw error message. Other traits can still run.

## Configuring the agent

Set `agent` in `traits.json` to an installed preset such as `"claude"` or
`"codex"`, or configure a custom command. Agent usage is billed separately from
the decision model allowance.

Traits runs the command from the project root with its read arguments. Use a
trusted command and restrict its tools to read access. The command receives the
prompt on stdin unless a standalone `{prompt}` argument takes its place. Write
only the findings to stdout and send diagnostics to stderr. Traits sends prelude
stdout only to the decision model.

```json
{
  "agent": {
    "command": "codex",
    "args": ["exec"],
    "read": ["--sandbox", "read-only", "-"],
    "edit": ["--sandbox", "workspace-write", "-"],
    "timeout": "10 minutes"
  }
}
```

Preludes use only `read`. Omit `edit` to disable
[post-evaluation fixes](dismissals.md).
