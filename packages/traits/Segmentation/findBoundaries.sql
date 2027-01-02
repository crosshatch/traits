select ranges from segmentBoundaries
where path = :path and digest = :digest
  and maxTokens = :maxTokens and overlapTokens = :overlapTokens
