select d.id, d.model, s.path, s.digest as segment, c.digest as criteria
from (select * from decisions where id > :after order by id limit 500) as d
join segments s on s.id = d.segment
join criteria c on c.id = d.criteria
order by d.id
