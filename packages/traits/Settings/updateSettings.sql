insert into settings (id, disabled) values (1, coalesce(:disabled::nullable(integer), false))
on conflict (id) do update set disabled = coalesce(:disabled::nullable(integer), disabled)
