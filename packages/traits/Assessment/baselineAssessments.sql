insert into assessments (path, model, fileDigest, criteriaDigest, complete, baselined)
select :path, :model, :fileDigest, r.criteriaDigest, false, true
from :rows::rows(criteriaDigest text not null) as r
where true
on conflict (path, model, fileDigest, criteriaDigest) do update set baselined = true where baselined = false
returning id
