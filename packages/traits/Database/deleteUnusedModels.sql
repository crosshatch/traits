delete from models
where not exists (select 1 from assessments where assessments.model = models.id)
  and not exists (select 1 from comparisons where comparisons.model = models.id)
