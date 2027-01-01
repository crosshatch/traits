select
  a.id,
  a.path,
  a.fileDigest,
  a.criteriaDigest,
  a.complete <> 0 as complete,
  a.baselined <> 0 as baselined,
  m.provider,
  m.model,
  s.id as segment,
  s.startLine,
  s.startColumn,
  s.endLine,
  s.endColumn,
  s.conformingProbability,
  s.violatingProbability,
  s.notApplicableProbability,
  s.dismissed
from (select * from assessments where id > :after order by id limit 500) as a
join models m on m.id = a.model
left join segments s on s.assessment = a.id
order by a.id, s.id
