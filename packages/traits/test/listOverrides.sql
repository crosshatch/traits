select s.path, s.digest as segment, c.digest as criteria, o.reason
from overrides o
join segments s on s.id = o.segment
join criteria c on c.id = o.criteria
order by o.id
