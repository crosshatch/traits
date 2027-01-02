delete from segmentBoundaries
where not exists (select 1 from segments where segments.path = segmentBoundaries.path)
