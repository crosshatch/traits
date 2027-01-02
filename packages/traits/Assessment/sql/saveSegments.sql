-- Adds the segments that are not saved yet.
insert into segments (path, digest)
select r.path, r.digest
from :rows::rows(path text not null, digest text not null) as r
where true
on conflict (path, digest) do nothing
