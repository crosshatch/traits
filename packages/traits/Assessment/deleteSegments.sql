delete from segments
where exists (
  select 1
  from :locations::rows(
    assessment integer not null,
    startLine integer,
    startColumn integer,
    endLine integer,
    endColumn integer
  ) as l
  where segments.assessment = l.assessment
    and segments.startLine is l.startLine
    and segments.startColumn is l.startColumn
    and segments.endLine is l.endLine
    and segments.endColumn is l.endColumn
)
returning
  assessment,
  startLine,
  startColumn,
  endLine,
  endColumn,
  conformingProbability,
  violatingProbability,
  notApplicableProbability,
  dismissed
