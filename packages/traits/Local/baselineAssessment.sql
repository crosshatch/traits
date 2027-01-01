update assessments
set baselined = true
where path = :path and model = :model and fileDigest = :fileDigest and criteriaDigest = :criteriaDigest
