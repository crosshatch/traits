select
  (select count(*) from models) as models,
  (select count(*) from segments) as segments,
  (select count(*) from criteria) as criteria,
  (select count(*) from decisions) as decisions,
  (select count(*) from overrides) as overrides,
  (select count(*) from comparisons) as comparisons,
  (select count(*) from locks) as locks,
  (select count(*) from settings) as settings
