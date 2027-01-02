delete from models
where not exists (select 1 from decisions where decisions.model = models.id)
  and not exists (select 1 from comparisons where comparisons.model = models.id)
