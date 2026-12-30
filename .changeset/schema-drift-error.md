---
"traits": patch
---

Traits now ships its database migrations and no longer installs `drizzle-kit`.
Starting with 0.7, Traits records the database version in `traits.sqlite` and
backs up the file before upgrading it. The database used by 0.6 stays in its old
location. For an unversioned preview database, see "Check the local databases"
in `SETUP.md`.
