update comparisons
set dismissed = r.reason
from :reviews::rows(first text not null, second text not null, reason text not null) as r
where comparisons.model = :model and comparisons.first = r.first and comparisons.second = r.second
