select
  a.id,
  a.path,
  a.fileDigest,
  a.criteriaDigest,
  a.complete <> 0 as complete,
  a.baselined <> 0 as baselined,
  m.provider,
  m.model
from assessments a
join models m on m.id = a.model
order by a.path, a.id
