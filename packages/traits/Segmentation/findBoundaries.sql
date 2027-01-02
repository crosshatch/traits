select ranges from segmentBoundaries
where path = :path and digest = :digest and version = :version
  and maxTokens = :maxTokens and overlapTokens = :overlapTokens
