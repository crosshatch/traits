insert into comparisons (model, first, second, relation, probability, dismissed)
select r.model, r.first, r.second, r.relation, r.probability, r.dismissed
from :rows::rows(
  model integer not null,
  first text not null,
  second text not null,
  relation text not null,
  probability real not null,
  dismissed text
) as r
where true
on conflict do nothing
returning id
