select id, path, model, fileDigest, criteriaDigest from assessments where id > :after order by id limit 500
