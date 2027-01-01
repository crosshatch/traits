insert into assessments (path, model, fileDigest, criteriaDigest, complete)
select :path, :model, :fileDigest, r.criteriaDigest, r.complete
from :rows::rows(criteriaDigest text not null, complete boolean not null) as r
where true
-- A partial save never takes away what another process has already completed.
on conflict (path, model, fileDigest, criteriaDigest) do update set complete = complete or excluded.complete
returning id, criteriaDigest
