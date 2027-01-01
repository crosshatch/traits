select
  s.id,
  s.startLine,
  s.startColumn,
  s.endLine,
  s.endColumn,
  s.conformingProbability,
  s.violatingProbability,
  s.notApplicableProbability,
  s.dismissed
from assessments a
join models m on m.id = a.model
join segments s on s.assessment = a.id
where a.path = :path
  and a.complete
  and a.fileDigest = :fileDigest
  and a.criteriaDigest = :criteriaDigest
  and m.provider = :provider
  and m.model = :model
  and s.startLine is :startLine::nullable(integer)
  and s.startColumn is :startColumn::nullable(integer)
  and s.endLine is :endLine::nullable(integer)
  and s.endColumn is :endColumn::nullable(integer)
limit 1
