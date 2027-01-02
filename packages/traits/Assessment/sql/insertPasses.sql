-- Passes every one of the segments for every one of the criteria. A pair passed or dismissed already is left as it is.
insert into overrides (segment, criteria)
select s.id, c.id
from :segments::rows(path text not null, digest text not null) as ps
cross join segments s on s.path = ps.path and s.digest = ps.digest
cross join :criteria::rows(digest text not null) as pc
cross join criteria c on c.digest = pc.digest
where true
on conflict (segment, criteria) do nothing
returning criteria
