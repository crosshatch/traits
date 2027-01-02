select d.segment, d.criteria, d.conformingProbability, d.violatingProbability, d.notApplicableProbability
from decisions d
join segments s on s.id = d.segment
join criteria c on c.id = d.criteria
join models m on m.id = d.model
where s.path = :path
  and s.digest = :segment
  and c.digest = :criteria
  and m.provider = :provider
  and m.model = :model
limit 1
