update assessments
set baselined = true
where id in (
  select a.id
  from :rows::rows(
    path text not null,
    model integer not null,
    fileDigest text not null,
    criteriaDigest text not null
  ) as r
  cross join assessments a on a.path = r.path
    and a.model = r.model
    and a.fileDigest = r.fileDigest
    and a.criteriaDigest = r.criteriaDigest
)
