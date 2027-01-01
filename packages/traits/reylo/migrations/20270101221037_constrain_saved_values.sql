CREATE TABLE new_assessments (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`model` integer NOT NULL,
	`fileDigest` text NOT NULL,
	`criteriaDigest` text NOT NULL,
	`complete` integer NOT NULL CHECK (`complete` IN (0, 1)),
	`baselined` integer DEFAULT false NOT NULL CHECK (`baselined` IN (0, 1)),
	CONSTRAINT `fk_assessments_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `assessments_path_model_fileDigest_criteriaDigest_unique` UNIQUE(`path`,`model`,`fileDigest`,`criteriaDigest`)
);
CREATE TABLE new_segments (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`assessment` integer NOT NULL,
	`startLine` integer,
	`startColumn` integer,
	`endLine` integer,
	`endColumn` integer,
	`conformingProbability` real NOT NULL CHECK (`conformingProbability` BETWEEN 0 AND 1),
	`violatingProbability` real NOT NULL CHECK (`violatingProbability` BETWEEN 0 AND 1),
	`notApplicableProbability` real NOT NULL CHECK (`notApplicableProbability` BETWEEN 0 AND 1),
	`dismissed` text,
	CONSTRAINT `fk_segments_assessment_assessments_id_fk` FOREIGN KEY (`assessment`) REFERENCES new_assessments(`id`) ON DELETE CASCADE,
	CONSTRAINT `segments_whole_file_or_located` CHECK (
		(`startLine` IS NULL) = (`startColumn` IS NULL)
		AND (`startLine` IS NULL) = (`endLine` IS NULL)
		AND (`startLine` IS NULL) = (`endColumn` IS NULL)
	)
);
insert into new_assessments (`id`, `path`, `model`, `fileDigest`, `criteriaDigest`, `complete`, `baselined`) select `id`, `path`, `model`, `fileDigest`, `criteriaDigest`, `complete` <> 0, `baselined` <> 0 from assessments
where `id` not in (
	select `assessment` from segments
	where `conformingProbability` not between 0 and 1
		or `violatingProbability` not between 0 and 1
		or `notApplicableProbability` not between 0 and 1
		or (`startLine` is null) <> (`startColumn` is null)
		or (`startLine` is null) <> (`endLine` is null)
		or (`startLine` is null) <> (`endColumn` is null)
);
delete from sqlite_sequence where name = 'new_assessments';
insert into sqlite_sequence (name, seq) select 'new_assessments', seq from sqlite_sequence where name = 'assessments';
insert into new_segments (`id`, `assessment`, `startLine`, `startColumn`, `endLine`, `endColumn`, `conformingProbability`, `violatingProbability`, `notApplicableProbability`, `dismissed`) select `id`, `assessment`, `startLine`, `startColumn`, `endLine`, `endColumn`, `conformingProbability`, `violatingProbability`, `notApplicableProbability`, `dismissed` from segments
where `assessment` in (select `id` from new_assessments)
	and `id` in (select max(`id`) from segments group by `assessment`, `startLine`, `startColumn`, `endLine`, `endColumn`);
delete from sqlite_sequence where name = 'new_segments';
insert into sqlite_sequence (name, seq) select 'new_segments', seq from sqlite_sequence where name = 'segments';
drop table segments;
drop table assessments;
alter table new_assessments rename to assessments;
alter table new_segments rename to segments;
CREATE INDEX `assessments_by_model` ON `assessments` (`model`);
CREATE TABLE new_comparisons (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`model` integer NOT NULL,
	`first` text NOT NULL,
	`second` text NOT NULL,
	`relation` text NOT NULL CHECK (`relation` IN ('duplicate', 'contradiction', 'overlap', 'distinct')),
	`probability` real NOT NULL CHECK (`probability` BETWEEN 0 AND 1),
	`dismissed` text,
	CONSTRAINT `fk_comparisons_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `comparisons_model_first_second_unique` UNIQUE(`model`,`first`,`second`)
);
insert into new_comparisons (`id`, `model`, `first`, `second`, `relation`, `probability`, `dismissed`) select `id`, `model`, `first`, `second`, `relation`, `probability`, `dismissed` from comparisons
where `relation` in ('duplicate', 'contradiction', 'overlap', 'distinct') and `probability` between 0 and 1;
delete from sqlite_sequence where name = 'new_comparisons';
insert into sqlite_sequence (name, seq) select 'new_comparisons', seq from sqlite_sequence where name = 'comparisons';
drop table comparisons;
alter table new_comparisons rename to comparisons;
CREATE TABLE new_settings (
	`id` integer PRIMARY KEY CHECK (`id` = 1),
	`disabled` integer DEFAULT false NOT NULL CHECK (`disabled` IN (0, 1))
);
insert into new_settings (`id`, `disabled`) select `id`, `disabled` <> 0 from settings where `id` = 1;
drop table settings;
alter table new_settings rename to settings;
CREATE UNIQUE INDEX `segments_by_location` ON `segments` (`assessment`,`startLine`,`startColumn`,`endLine`,`endColumn`);
CREATE UNIQUE INDEX `segments_whole_file` ON `segments` (`assessment`) WHERE `startLine` IS NULL;
