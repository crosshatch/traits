delete from criteria
where not exists (select 1 from decisions where decisions.criteria = criteria.id)
  and not exists (select 1 from overrides where overrides.criteria = criteria.id)
