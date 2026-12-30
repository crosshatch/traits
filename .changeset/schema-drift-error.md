---
"traits": patch
---

Traits now ships its database migrations and no longer installs `drizzle-kit`.
It records the database version in `traits.sqlite` and upgrades the file itself
when a release changes its tables, saving a copy beside it first. An upgrade
that fails leaves the database as it was. The database used by 0.6 stays in its
old location. When Traits refuses a database, an agent can repair it with "Check
the local databases" in `SETUP.md`.
