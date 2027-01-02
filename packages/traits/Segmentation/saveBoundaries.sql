insert into segmentBoundaries (path, digest, maxTokens, overlapTokens, ranges)
values (:path, :digest, :maxTokens, :overlapTokens, :ranges)
on conflict (path) do update set
  digest = excluded.digest,
  maxTokens = excluded.maxTokens,
  overlapTokens = excluded.overlapTokens,
  ranges = excluded.ranges
