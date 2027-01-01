select
  (select count(*) from models) as models,
  (select count(*) from assessments) as assessments,
  (select count(*) from segments) as segments,
  (select count(*) from comparisons) as comparisons,
  (select count(*) from locks) as locks,
  (select count(*) from settings) as settings
