insert into segmentBoundaries (path, digest, version, maxTokens, overlapTokens, ranges)
values (:path, :digest, :version, :maxTokens, :overlapTokens, :ranges)
on conflict (path) do update set
  digest = excluded.digest,
  version = excluded.version,
  maxTokens = excluded.maxTokens,
  overlapTokens = excluded.overlapTokens,
  ranges = excluded.ranges
