insert into overrides (segment, criteria, reason)
select s.id, c.id, r.reason
from :rows::rows(path text not null, segment text not null, criteria text not null, reason text) as r
cross join segments s on s.path = r.path and s.digest = r.segment
cross join criteria c on c.digest = r.criteria
where true
on conflict (segment, criteria) do nothing
returning id
