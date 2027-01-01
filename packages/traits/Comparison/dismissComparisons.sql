with d as materialized (
  select c.id, r.reason
  from :reviews::rows(first text not null, second text not null, reason text not null) as r
  cross join comparisons c on r.first = c.first and r.second = c.second
  where c.model = :model
)
update comparisons
set dismissed = d.reason
from d
where comparisons.id = d.id
