select c.id, c.first, c.second, c.relation, c.probability, c.dismissed, m.provider, m.model
from comparisons c
join models m on m.id = c.model
where c.id > :after
order by c.id
limit 500
