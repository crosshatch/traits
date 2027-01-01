select c.first, c.second, c.relation, c.probability, c.dismissed
from comparisons c
join :pairs::rows(first text not null, second text not null) as p on p.first = c.first and p.second = c.second
where c.model = :model
