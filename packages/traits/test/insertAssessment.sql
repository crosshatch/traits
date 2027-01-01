insert into assessments (path, model, fileDigest, criteriaDigest, complete, baselined)
values (:path, :model, :fileDigest, :criteriaDigest, :complete, :baselined)
on conflict do nothing
returning id
