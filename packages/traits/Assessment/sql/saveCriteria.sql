-- Adds the versions of criteria that are not saved yet.
insert into criteria (digest)
select r.digest
from :rows::rows(digest text not null) as r
where true
on conflict (digest) do nothing
