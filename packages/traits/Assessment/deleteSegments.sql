delete from segments
where id in (
  select s.id
  from :locations::rows(
    assessment integer not null,
    startLine integer,
    startColumn integer,
    endLine integer,
    endColumn integer
  ) as l
  cross join segments s on s.assessment = l.assessment
    and s.startLine is l.startLine
    and s.startColumn is l.startColumn
    and s.endLine is l.endLine
    and s.endColumn is l.endColumn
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
