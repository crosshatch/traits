delete from segments
where not exists (select 1 from decisions where decisions.segment = segments.id)
  and not exists (select 1 from overrides where overrides.segment = segments.id)
