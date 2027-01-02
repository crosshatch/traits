select
  s.path,
  s.digest as segment,
  c.digest as criteria,
  m.provider,
  m.model,
  d.conformingProbability,
  d.violatingProbability,
  d.notApplicableProbability
from decisions d
join segments s on s.id = d.segment
join criteria c on c.id = d.criteria
join models m on m.id = d.model
order by d.id
