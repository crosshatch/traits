insert into overrides (segment, criteria, reason) values (:segment, :criteria, :reason::text)
on conflict (segment, criteria) do nothing
returning id
