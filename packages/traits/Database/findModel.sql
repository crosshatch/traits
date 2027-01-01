-- The row of a model something was saved from, if any was. Nothing is written.
select id from models where provider = :provider and model = :model
