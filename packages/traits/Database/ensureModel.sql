-- The row of a model, added when it is not saved yet.
insert into models (provider, model) values (:provider, :model)
on conflict (provider, model) do update set provider = excluded.provider
returning id
