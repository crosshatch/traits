-- Each pair of a segment and criteria that the model decided or that an override passes.
select
  s.path,
  s.digest as segment,
  c.digest as criteria,
  d.conformingProbability,
  d.violatingProbability,
  d.notApplicableProbability,
  o.id as override,
  o.reason
from :segments::rows(path text not null, digest text not null) as ps
cross join segments s on s.path = ps.path and s.digest = ps.digest
cross join :criteria::rows(digest text not null) as pc
cross join criteria c on c.digest = pc.digest
left join decisions d on d.segment = s.id
  and d.criteria = c.id
  and d.model = (select id from models where provider = :provider and model = :model)
left join overrides o on o.segment = s.id and o.criteria = c.id
where d.id is not null or o.id is not null
