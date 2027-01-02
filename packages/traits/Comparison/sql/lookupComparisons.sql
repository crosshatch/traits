select c.first, c.second, c.relation, c.probability, c.dismissed
from :pairs::rows(first text not null, second text not null) as p
cross join comparisons c on p.first = c.first and p.second = c.second
where c.model = :model
