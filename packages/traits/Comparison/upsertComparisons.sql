insert into comparisons (model, first, second, relation, probability, dismissed)
select :model, r.first, r.second, r.relation, r.probability, r.dismissed
from :rows::rows(
  first text not null,
  second text not null,
  relation text not null,
  probability real not null,
  dismissed text
) as r
where true
on conflict (model, first, second) do update set
  relation = excluded.relation,
  probability = excluded.probability,
  dismissed = coalesce(excluded.dismissed, dismissed)
