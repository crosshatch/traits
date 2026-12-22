---
name: error-suffix-on-error-classes
path: "**/*.{ts,tsx,mts,cts}"
content: extends\s+[\w.]*Error\b
subject:
  Classes whose instances are placed in an Effect error channel, such as
  S.TaggedError, Data.TaggedError, Data.Error or Error subclasses, including
  test-local ones. Tagged-union or tagged-enum reason variants carried as data
  inside an error are out of scope.
assertion:
  The class name ends in Error and its _tag, when it has one, is exactly the
  class name.
purpose:
  Make errors recognizable in signatures, catchTag handlers and logs, and keep a
  tag searchable by its class name.
---

```diff
-export class UserNotFound extends S.TaggedError<UserNotFound>()("UserNotFound", { id: S.String }) {}
+export class UserNotFoundError extends S.TaggedError<UserNotFoundError>()("UserNotFoundError", { id: S.String }) {}
```
