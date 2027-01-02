select
  d.id,
  s.digest as segment,
  s.path,
  c.digest as criteria,
  m.provider,
  m.model,
  d.conformingProbability,
  d.violatingProbability,
  d.notApplicableProbability
from (select * from decisions where id > :after order by id limit 500) as d
join segments s on s.id = d.segment
join criteria c on c.id = d.criteria
join models m on m.id = d.model
order by d.id
