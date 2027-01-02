insert into decisions (segment, criteria, model, conformingProbability, violatingProbability, notApplicableProbability)
select s.id, c.id, r.model, r.conformingProbability, r.violatingProbability, r.notApplicableProbability
from :rows::rows(
  path text not null,
  segment text not null,
  criteria text not null,
  model integer not null,
  conformingProbability real not null,
  violatingProbability real not null,
  notApplicableProbability real not null
) as r
cross join segments s on s.path = r.path and s.digest = r.segment
cross join criteria c on c.digest = r.criteria
where true
on conflict (segment, criteria, model) do nothing
returning id
