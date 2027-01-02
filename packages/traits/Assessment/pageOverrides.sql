select o.id, s.path, s.digest as segment, c.digest as criteria
from (select * from overrides where id > :after order by id limit 500) as o
join segments s on s.id = o.segment
join criteria c on c.id = o.criteria
order by o.id
