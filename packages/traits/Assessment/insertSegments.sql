insert into segments :segments::rows(
  assessment integer not null,
  startLine integer,
  startColumn integer,
  endLine integer,
  endColumn integer,
  conformingProbability real not null,
  violatingProbability real not null,
  notApplicableProbability real not null,
  dismissed text
)
