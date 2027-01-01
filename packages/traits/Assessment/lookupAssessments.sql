select
  a.criteriaDigest,
  a.complete <> 0 as complete,
  a.baselined <> 0 as baselined,
  s.id as segment,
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
left join segments s on s.assessment = a.id
where a.path = :path
  and a.fileDigest = :fileDigest
  and m.provider = :provider
  and m.model = :model
  and a.criteriaDigest in (select digest from :digests::rows(digest text not null))
order by a.criteriaDigest, s.startLine, s.startColumn
