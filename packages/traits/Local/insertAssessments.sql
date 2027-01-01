insert into assessments (path, model, fileDigest, criteriaDigest, complete, baselined)
select r.path, r.model, r.fileDigest, r.criteriaDigest, r.complete, r.baselined
from :rows::rows(
  path text not null,
  model integer not null,
  fileDigest text not null,
  criteriaDigest text not null,
  complete boolean not null,
  baselined boolean not null
) as r
where true
on conflict do nothing
returning id, path, model, fileDigest, criteriaDigest
