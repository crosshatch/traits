delete from comparisons where id in (select id from :ids::rows(id integer not null))
