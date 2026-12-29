---
"traits": patch
---

From this release on, a later release brings `traits.sqlite` to its own schema
when it opens it, after copying the file to `traits.sqlite-before-<migration>`.
The migrations are part of the package, so it no longer installs `drizzle-kit`.
Traits refuses a store whose schema it does not know. The error names the file
and shows the current schema and the schema of the file, so an agent can migrate
the store in place and keep past checks. `SETUP.md` has the procedure under
"Check the local databases".
