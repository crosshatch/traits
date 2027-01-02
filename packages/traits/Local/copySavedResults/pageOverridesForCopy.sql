select o.id, s.digest as segment, s.path, c.digest as criteria, o.reason
from (select * from overrides where id > :after order by id limit 500) as o
join segments s on s.id = o.segment
join criteria c on c.id = o.criteria
order by o.id
